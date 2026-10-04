/**
 * POST /api/mock/stream — one interviewer turn, streamed as Server-Sent Events.
 *
 * Body: { sessionId, kind: "message" | "hint", text?, code?, language? }
 *
 * Flow:
 *   1. Clerk auth → app user; session must be theirs and in_progress, under
 *      the hard time cap and the 50-turn cap. Guard failures return plain
 *      JSON with a 4xx before any streaming starts.
 *   2. Append the candidate turn (atomic JSONB append) + code snapshot.
 *   3. Stream the model's reply: `data: {"type":"delta","text":…}` frames,
 *      then `{"type":"done"}` — or `{"type":"error","message":…}`.
 *   4. On completion, append the interviewer turn + add token usage.
 *
 * The AI call is NOT tied to the client connection: if the tab closes
 * mid-turn, generation still finishes and the turn is saved, so the
 * transcript stays consistent for resume.
 */
import { z } from "zod";
import { auth } from "@clerk/nextjs/server";
import { db } from "@/db";
import type { MockTranscriptEntry } from "@/db/schema";
import { ensureUser } from "@/server/user";
import { AiError, streamChat } from "@/server/ai";
import { buildInterviewerMessages } from "@/server/mock/prompts";
import {
  MAX_TURNS,
  addUsage,
  appendTranscript,
  candidateTurns,
  elapsedMin,
  isPastHardTimeout,
  loadInterviewContext,
  saveCodeSnapshot,
} from "@/server/mock/session";
import { MAX_CODE_CHARS } from "@/server/routers/dsa";
import { mockInterviews } from "@/db/schema";
import { and, eq } from "drizzle-orm";

const bodySchema = z.object({
  sessionId: z.string().uuid(),
  kind: z.enum(["message", "hint"]),
  text: z.string().trim().max(4000).optional(),
  code: z.string().max(MAX_CODE_CHARS).optional(),
  language: z.string().max(40).optional(),
});

// One in-flight turn per session (double-send / two tabs). In-memory, like
// the other limits. TODO(prod): Redis lock.
const inFlight = new Set<string>();

const HINT_TEXT = "Could I get a hint?";

function jsonError(status: number, message: string, code?: string) {
  return Response.json({ error: message, code }, { status });
}

export async function POST(req: Request) {
  const { userId: clerkId } = await auth();
  if (!clerkId) return jsonError(401, "Sign in first.");
  const user = await ensureUser();
  if (!user) return jsonError(401, "Sign in first.");

  let body: z.infer<typeof bodySchema>;
  try {
    body = bodySchema.parse(await req.json());
  } catch {
    return jsonError(400, "Invalid request.");
  }
  if (body.kind === "message" && !body.text) {
    return jsonError(400, "Type a reply first.");
  }

  const session = await db.query.mockInterviews.findFirst({
    where: and(
      eq(mockInterviews.id, body.sessionId),
      eq(mockInterviews.userId, user.id),
    ),
  });
  if (!session) return jsonError(404, "Mock not found.");
  if (session.status !== "in_progress") {
    return jsonError(409, "This mock has already ended.", "ended");
  }
  if (isPastHardTimeout(session)) {
    return jsonError(409, "Time's up — this mock hit the hard time limit.", "time_up");
  }
  if (candidateTurns(session.transcript) >= MAX_TURNS) {
    return jsonError(
      409,
      `You've used all ${MAX_TURNS} turns for this mock. End the interview to get feedback.`,
      "turn_cap",
    );
  }
  if (inFlight.has(session.id)) {
    return jsonError(429, "The interviewer is still replying.");
  }
  inFlight.add(session.id);

  try {
    // ── Record the candidate turn ──
    const codeChanged =
      body.code !== undefined && body.code.trim() !== (session.finalCode ?? "").trim();
    const candidate: MockTranscriptEntry = {
      role: "candidate",
      text: body.kind === "hint" ? HINT_TEXT : body.text!,
      ts: Date.now(),
      ...(body.kind === "hint"
        ? { kind: "hint" as const }
        : codeChanged
          ? { kind: "code" as const }
          : {}),
    };
    await appendTranscript(db, session.id, [candidate]);
    if (body.code !== undefined) {
      await saveCodeSnapshot(
        db,
        session.id,
        body.code,
        body.language ?? session.language,
      );
    }

    const ctx = await loadInterviewContext(db, session, user.name);
    const messages = buildInterviewerMessages(
      ctx,
      [...(session.transcript ?? []), candidate],
      {
        elapsedMin: elapsedMin(session),
        code: body.code ?? session.finalCode,
        language: body.language ?? session.language,
        hint: body.kind === "hint",
      },
    );

    const encoder = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        let open = true;
        const send = (data: unknown) => {
          if (!open) return;
          try {
            controller.enqueue(encoder.encode(`data: ${JSON.stringify(data)}\n\n`));
          } catch {
            open = false; // client went away — keep generating, stop writing
          }
        };

        try {
          for await (const ev of streamChat({ messages, maxTokens: 2048 })) {
            if (ev.type === "delta") {
              send({ type: "delta", text: ev.text });
            } else {
              const text = ev.text || "Go on — I'm listening.";
              await appendTranscript(db, session.id, [
                {
                  role: "interviewer",
                  text,
                  ts: Date.now(),
                  ...(body.kind === "hint" ? { kind: "hint" as const } : {}),
                },
              ]);
              await addUsage(db, session.id, ev.usage);
              send({ type: "done", text });
            }
          }
        } catch (err) {
          console.error("mock stream failed", err);
          send({
            type: "error",
            message:
              err instanceof AiError
                ? err.message
                : "The interviewer hit a snag. Try sending that again.",
          });
        } finally {
          inFlight.delete(session.id);
          if (open) {
            try {
              controller.close();
            } catch {
              /* already closed */
            }
          }
        }
      },
    });

    return new Response(stream, {
      headers: {
        "content-type": "text/event-stream; charset=utf-8",
        "cache-control": "no-cache, no-transform",
        connection: "keep-alive",
        "x-accel-buffering": "no",
      },
    });
  } catch (err) {
    inFlight.delete(session.id);
    console.error("mock stream setup failed", err);
    return jsonError(500, "Couldn't start the interviewer's reply.");
  }
}
