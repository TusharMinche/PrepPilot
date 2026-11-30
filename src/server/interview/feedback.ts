/**
 * Post-call feedback: transcript (+ the question plan) → scored report.
 *
 * Runs in the background via `after()` once an interview ends, and can be
 * re-requested from the feedback page. Progress is tracked on the row:
 * feedbackStatus null → "pending" → "ready" | "failed" | "skipped".
 */
import { z } from "zod";
import { and, eq, isNull, lt, or } from "drizzle-orm";
import { db } from "@/db";
import { interviews, type InterviewFeedback } from "@/db/schema";
import { mergeTurns } from "@/lib/transcript";
import { env } from "@/env";
import { AiError, completeJson } from "../ai";

/** A pending job older than this is assumed dead (server restart etc.) and may be retried. */
export const FEEDBACK_STALE_MS = 3 * 60_000;
const MIN_CANDIDATE_TURNS = 2;

const feedbackSchema = z.object({
  overallScore: z.number().int().min(0).max(100),
  verdict: z.enum(["strong_hire", "hire", "lean_hire", "no_hire"]),
  summary: z.string().min(1).max(1200),
  criteria: z
    .array(
      z.object({
        name: z.string().min(1).max(60),
        score: z.number().int().min(1).max(10),
        comment: z.string().min(1).max(500),
      }),
    )
    .length(4),
  strengths: z.array(z.string().min(1).max(300)).min(1).max(5),
  improvements: z.array(z.string().min(1).max(300)).min(1).max(5),
  questions: z
    .array(
      z.object({
        question: z.string().min(1).max(400),
        answerSummary: z.string().max(600),
        rating: z.enum(["strong", "ok", "weak"]),
        feedback: z.string().min(1).max(600),
        betterAnswer: z.string().max(800),
      }),
    )
    .max(25),
}) satisfies z.ZodType<InterviewFeedback>;

/**
 * Mark the interview's feedback as pending, unless it's already ready or a
 * fresh job is running. Returns true when the caller should run the job.
 */
export async function claimFeedbackJob(id: string): Promise<boolean> {
  const staleBefore = new Date(Date.now() - FEEDBACK_STALE_MS);
  const res = await db
    .update(interviews)
    .set({ feedbackStatus: "pending", feedbackRequestedAt: new Date() })
    .where(
      and(
        eq(interviews.id, id),
        eq(interviews.status, "completed"),
        or(
          isNull(interviews.feedbackStatus),
          eq(interviews.feedbackStatus, "failed"),
          and(eq(interviews.feedbackStatus, "pending"), lt(interviews.feedbackRequestedAt, staleBefore)),
        ),
      ),
    )
    .returning({ id: interviews.id });
  return res.length > 0;
}

export async function generateFeedback(id: string): Promise<void> {
  const row = await db.query.interviews.findFirst({ where: eq(interviews.id, id) });
  if (!row) return;

  const turns = mergeTurns(row.transcript);
  if (turns.filter((t) => t.role === "candidate").length < MIN_CANDIDATE_TURNS) {
    await db.update(interviews).set({ feedbackStatus: "skipped" }).where(eq(interviews.id, id));
    return;
  }

  const role = row.config.type === "dsa" ? "Software Engineer" : row.config.role;
  const planText = row.plan
    ? row.plan.topics.map((t) => `- ${t.title}: ${t.questions.join(" | ")}`).join("\n")
    : "(no plan)";
  const transcriptText = turns
    .map((t) => `${t.role === "interviewer" ? "INTERVIEWER" : "CANDIDATE"}: ${t.text}`)
    .join("\n");

  try {
    const data = await withFallback((model) => completeJson({
      model,
      schema: feedbackSchema,
      maxTokens: 8192,
      timeoutMs: 120_000,
      messages: [
        {
          role: "system",
          content: `You are a senior engineering interviewer writing honest, specific feedback on a spoken ${row.type} interview for a ${role} role.

The transcript comes from live speech-to-text: ignore transcription errors, filler words and misspelled names (e.g. "Beema plan" = "Bimaplan"). Judge the substance.

Return JSON:
{
  "overallScore": integer 0-100,
  "verdict": "strong_hire" | "hire" | "lean_hire" | "no_hire",
  "summary": "3-4 sentences: overall impression and the single most important thing to fix",
  "criteria": [ exactly 4, in this order:
    { "name": "Communication", ... }, { "name": "Technical depth", ... },
    { "name": "Problem solving", ... }, { "name": "Ownership & impact", ... }
    each: { "name", "score": integer 1-10, "comment": "1-2 sentences citing what they said" } ],
  "strengths": [2-4 short, specific points],
  "improvements": [2-4 short, actionable points],
  "questions": [ one per main question the interviewer asked (skip greetings, small talk and closing), in order:
    { "question": "the question, cleaned up",
      "answerSummary": "what the candidate actually said, 1-2 sentences",
      "rating": "strong" | "ok" | "weak",
      "feedback": "what was good / missing, 1-2 sentences",
      "betterAnswer": "2-4 sentences showing how a strong candidate would answer, using their real experience" } ]
}

Scoring guide: 85+ = clearly strong, 70-84 = solid with gaps, 50-69 = mixed, below 50 = weak. Be calibrated, not generous. Cite specifics from the transcript; no generic advice.`,
        },
        {
          role: "user",
          content: `Planned topics:\n${planText}\n\nTranscript:\n${transcriptText}`,
        },
      ],
    }).then((r) => r.data));

    await db
      .update(interviews)
      .set({ feedback: data, score: data.overallScore, feedbackStatus: "ready" })
      .where(eq(interviews.id, id));
  } catch (err) {
    console.error("[feedback]", id, err);
    await db.update(interviews).set({ feedbackStatus: "failed" }).where(eq(interviews.id, id));
  }
}

/**
 * Free-tier Gemini models regularly return 503 "high demand" / 429. Try the
 * feedback model twice with backoff, then the default model twice.
 */
async function withFallback<T>(run: (model: string) => Promise<T>): Promise<T> {
  const models = [...new Set([env.FEEDBACK_MODEL, env.MOCK_MODEL])];
  let last: unknown;
  for (const model of models) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        return await run(model);
      } catch (err) {
        last = err;
        const status = err instanceof AiError ? err.status : undefined;
        const transient = status === 429 || status === 500 || status === 503 || status === 504;
        if (!transient) break; // bad output etc. → next model
        await new Promise((r) => setTimeout(r, 4000 * (attempt + 1)));
      }
    }
  }
  throw last;
}
