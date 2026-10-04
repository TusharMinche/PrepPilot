/**
 * POST /api/mock/stream — one interviewer turn, streamed as Server-Sent Events.
 *
 * Body: { sessionId, kind: "message" | "hint", text?, code?, language?,
 *         inputMode?: "spoken" | "typed", phase?, voiceCall?, signal? }
 *
 * Flow:
 *   1. Clerk auth → app user; session must be theirs and in_progress, under
 *      the hard time cap and the 50-turn cap. Guard failures return plain
 *      JSON with a 4xx before any streaming starts.
 *   2. Append the candidate turn (atomic JSONB append) + code snapshot.
 *   3. Stream the model's reply: `data: {"type":"delta","text":…}` frames,
 *      then `{"type":"done", phase?}` — or `{"type":"error","message":…}`.
 *      The hidden [[START_CODING]] marker is filtered out of the stream;
 *      when it appeared, `done` carries `phase: "coding"`. A 429 before any
 *      text triggers one automatic retry (`{"type":"status"}` meanwhile).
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
import { START_CODING_RE, buildInterviewerMessages } from "@/server/mock/prompts";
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
  // Composer turns only: dictated via push-to-talk vs typed.
  inputMode: z.enum(["spoken", "typed"]).optional(),
  // Interview phase the client is in (drives the interviewer's behaviour),
  // whether this is the continuous voice call, and phase signals.
  phase: z.enum(["discuss", "coding", "review"]).optional(),
  voiceCall: z.boolean().optional(),
  signal: z.enum(["done_coding"]).optional(),
});

// One in-flight turn per session (double-send / two tabs). In-memory, like
// the other limits. TODO(prod): Redis lock.
const inFlight = new Set<string>();

const HINT_TEXT = "Could I get a hint?";
const RATE_LIMIT_RETRY_MS = 4000;

/**
 * Strips the hidden start-coding marker out of a streamed reply. A marker
 * can arrive split across deltas ("[[START_" + "CODING]]"), so any trailing
 * text that could still become one is held back until the next delta (or
 * the end of the stream) settles it.
 */
function createMarkerFilter() {
  let held = "";
  let found = false;
  const strip = (t: string) =>
    t.replace(START_CODING_RE, () => {
      found = true;
      return "";
    });
  return {
    push(delta: string): string {
      const text = strip(held + delta);
      const open = text.lastIndexOf("[[");
      const cut =
        open !== -1 && !text.includes("]]", open)
          ? open
          : text.endsWith("[")
            ? text.length - 1
            : text.length;
      held = text.slice(cut);
      return text.slice(0, cut);
    },
    flush(): string {
      const rest = strip(held);
      held = "";
      return rest;
    },
    get found() {
      return found;
    },
  };
}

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
      ...(body.kind === "message" && body.inputMode
        ? { inputMode: body.inputMode }
        : {}),
      ...(body.signal ? { signal: body.signal } : {}),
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
        phase: body.phase,
        voiceCall: body.voiceCall,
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
          const marker = createMarkerFilter();
          let emitted = false;
          // One automatic retry when the (free-tier) provider rate-limits us
          // before any text went out — a voice call shouldn't just die.
          for (let attempt = 0; ; attempt++) {
            try {
              for await (const ev of streamChat({ messages, maxTokens: 2048 })) {
                if (ev.type === "delta") {
                  const safe = marker.push(ev.text);
                  if (safe) {
                    emitted = true;
                    send({ type: "delta", text: safe });
                  }
                  continue;
                }
                const tail = marker.flush();
                if (tail) send({ type: "delta", text: tail });
                const startCoding = marker.found && body.phase !== "coding";
                const text =
                  ev.text.replace(START_CODING_RE, "").trim() ||
                  (startCoding
                    ? "Sounds good — go ahead and code it up."
                    : "Go on — I'm listening.");
                await appendTranscript(db, session.id, [
                  {
                    role: "interviewer",
                    text,
                    ts: Date.now(),
                    ...(body.kind === "hint" ? { kind: "hint" as const } : {}),
                    ...(startCoding ? { signal: "start_coding" as const } : {}),
                  },
                ]);
                await addUsage(db, session.id, ev.usage);
                send({
                  type: "done",
                  text,
                  ...(startCoding ? { phase: "coding" } : {}),
                });
              }
              break;
            } catch (err) {
              const retryable =
                err instanceof AiError &&
                err.status === 429 &&
                !emitted &&
                attempt === 0;
              if (!retryable) throw err;
              send({ type: "status", message: "retrying" });
              await new Promise((r) => setTimeout(r, RATE_LIMIT_RETRY_MS));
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
