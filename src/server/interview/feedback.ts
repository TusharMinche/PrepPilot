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
import { ROUND_META, isCodingRound } from "@/lib/rounds";
import { minutesFor } from "./plans";
import { env } from "@/env";
import { completeJson, withModelFallback } from "../ai";

/** A pending job older than this is assumed dead (server restart etc.) and may be retried. */
export const FEEDBACK_STALE_MS = 3 * 60_000;
/** Below this many words from the candidate (and no code), there's nothing to score. */
const MIN_CANDIDATE_WORDS = 60;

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
  // Code beyond LeetCode's starter snippet counts as an attempt.
  const wroteCode =
    !!row.code?.source.trim() &&
    row.code.source.trim() !== (row.problem?.snippets[row.code.language] ?? "").trim();
  const candidateWords = turns
    .filter((t) => t.role === "candidate")
    .reduce((n, t) => n + t.text.split(/\s+/).filter(Boolean).length, 0);
  if (candidateWords < MIN_CANDIDATE_WORDS && !wroteCode) {
    await db.update(interviews).set({ feedbackStatus: "skipped" }).where(eq(interviews.id, id));
    return;
  }

  const c = row.config;
  const role = c.type === "dsa" ? "Software Engineer" : c.role;
  const coding = isCodingRound(c);
  const design = coding && row.problem?.kind === "lld";
  const what =
    c.type === "company"
      ? `${ROUND_META[c.round].label} round of a ${c.company} interview`
      : design
        ? "low-level design interview"
        : coding
          ? "DSA coding interview"
        : `${row.type} interview`;
  const criteria = criteriaFor(c);
  const planned = minutesFor(c);
  const lasted = row.durationSec != null ? Math.max(1, Math.round(row.durationSec / 60)) : null;
  const endedBy =
    row.endedReason === "user_ended"
      ? "the candidate ended it"
      : row.endedReason === "interviewer_ended"
        ? "the interviewer finished"
        : row.endedReason === "time_up"
          ? "time ran out"
          : "the call ended";
  const session = `Session: ${lasted ?? "?"} of ${planned} planned minutes; ${endedBy}.`;
  const planText = row.plan
    ? row.plan.topics.map((t) => `- ${t.title}: ${t.questions.join(" | ")}`).join("\n")
    : "(no plan)";
  const transcriptText = withoutNoise(turns)
    .map((t) => `${t.role === "interviewer" ? "INTERVIEWER" : "CANDIDATE"}: ${t.text}`)
    .join("\n");

  try {
    const data = await withModelFallback([env.FEEDBACK_MODEL, env.MOCK_MODEL, env.LITE_MODEL], (model) => completeJson({
      model,
      schema: feedbackSchema,
      maxTokens: 8192,
      timeoutMs: 120_000,
      messages: [
        {
          role: "system",
          content: `You are a senior engineering interviewer writing honest, specific feedback on the spoken ${what} for a ${role} role.

The transcript comes from live speech-to-text: ignore transcription errors, filler words and misspelled names (e.g. "Beema plan" = "Bimaplan"). Short fragments in other languages, unrelated words, "hello?" or "what was the question?" are usually background noise, other people near the microphone, or a dropped connection — ignore them entirely: never mention them, and never judge the candidate's language, accent, or how they handled audio problems. Judge the substance of their answers.

Return JSON:
{
  "overallScore": integer 0-100,
  "verdict": "strong_hire" | "hire" | "lean_hire" | "no_hire",
  "summary": "3-4 sentences written to the candidate as \"you\": overall impression and the single most important thing to fix",
  "criteria": [ exactly 4, in this order: ${criteria.map((n) => `{ "name": "${n}", ... }`).join(", ")}
    each: { "name", "score": integer 1-10, "comment": "1-2 sentences to the candidate (\"you\"), citing what they said" } ],
  "strengths": [2-4 short, specific points],
  "improvements": [2-4 short, actionable points],
  "questions": [ one per main question the interviewer asked (skip greetings, small talk and closing), in order:
    { "question": "the question, cleaned up",
      "answerSummary": "what the candidate actually said, 1-2 sentences",
      "rating": "strong" | "ok" | "weak",
      "feedback": "what was good / missing, 1-2 sentences",
      "betterAnswer": "2-4 sentences showing how a strong candidate would answer, using their real experience" } ]
}

${design ? "This was a low-level design round. Judge the final code as a design: are the core entities and responsibilities right, are abstractions and interfaces sensible, is it extensible (could it absorb the interviewer's follow-ups), are patterns used where they help (not forced), and is concurrency considered where relevant? Credit clarifying requirements before designing. In \"questions\", cover the stages (requirements, entities, code, review, follow-ups) as asked; \"betterAnswer\" for the design should describe a strong class structure in words (no code).\n\n" : ""}${coding && !design ? "This was a coding round. Judge the final code yourself: is it correct (trace it on the examples and edge cases), what are its time and space complexity, and is it optimal? Credit a clear approach explained before coding, and good handling of the interviewer's questions. In \"questions\", cover the main stages (clarifying, approach, implementation, review/optimization) as asked; \"betterAnswer\" for the implementation should describe the optimal approach in words (no code).\n\n" : ""}${c.type === "company" && c.round === "behavioral" ? "Judge answers on a specific real situation, the candidate's own actions, and a clear result (STAR). Generic or hypothetical answers score low.\n\n" : ""}Criterion scores (1-10), use the full range. Compare each answer with what a strong candidate at this level would say:
1-2 nothing relevant shown · 3-4 surface-level, vague or largely incorrect · 5-6 partly right, with clear gaps · 7-8 solid and specific, minor gaps · 9-10 exceptional, what a strong hire says.
Hard caps: an answer that only describes what happens (the happy path) without how or why, or that needed repeated probing and stayed vague, is at most 5 for that criterion. Textbook definitions without their own example are at most 6.

Overall score: about the average of the four criteria × 10 (within ±8). Bands: 85+ clearly strong, 70-84 solid with gaps, 55-69 mixed, below 55 weak. The verdict follows the score: 85+ strong_hire, 70-84 hire, 55-69 lean_hire, below 55 no_hire.

Coverage: judge only what actually happened. If the interview ended early, say so in the summary and don't invent answers to questions never asked. Don't mark down topics never reached, but an interview that covered little can't show much: keep the overall score at or below 60 when less than a third of the planned time was used.

Be calibrated, not generous, and cite specifics from the transcript; no generic advice. Address the candidate as "you".`,
        },
        {
          role: "user",
          content: `${session}\n\n` + (coding && row.problem
            ? `Problem: "${row.problem.title}" (${row.problem.difficulty})\n"""\n${row.problem.text.slice(0, 4000)}\n"""\n\nCandidate's final code (${row.code?.language ?? "none"}${row.code?.submittedAt ? ", submitted" : ", NOT submitted"}):\n"""\n${row.code?.source?.trim() || "(no code written)"}\n"""\n\nTranscript:\n${transcriptText}`
            : `Planned topics:\n${planText}\n\nTranscript:\n${transcriptText}`),
        },
      ],
    }).then((r) => r.data));

    const report = calibrate(data);
    await db
      .update(interviews)
      .set({ feedback: report, score: report.overallScore, feedbackStatus: "ready" })
      .where(eq(interviews.id, id));
  } catch (err) {
    console.error("[feedback]", id, err);
    await db.update(interviews).set({ feedbackStatus: "failed" }).where(eq(interviews.id, id));
  }
}

function criteriaFor(c: (typeof interviews.$inferSelect)["config"]): string[] {
  if (c.type === "company" && c.round === "lld") {
    return ["Requirements & scoping", "Object-oriented design", "Extensibility & patterns", "Communication"];
  }
  if (isCodingRound(c)) return ["Problem solving", "Code correctness", "Complexity & optimization", "Communication"];
  if (c.type === "company" && c.round === "behavioral") {
    return ["Communication", "Structure (STAR)", "Ownership & impact", "Values fit"];
  }
  if (c.type === "company") return ["Communication", "Technical depth", "CS fundamentals", "Problem solving"];
  return ["Communication", "Technical depth", "Problem solving", "Ownership & impact"];
}

/**
 * Keep the headline consistent: the overall score stays close to the
 * criteria average, and the verdict always matches the score band.
 */
function calibrate(f: InterviewFeedback): InterviewFeedback {
  // Ground the headline in specific answers: blend the criteria average with
  // the per-question ratings (strong 85 / ok 60 / weak 35).
  const avg = (f.criteria.reduce((n, c) => n + c.score, 0) / f.criteria.length) * 10;
  const points = { strong: 85, ok: 60, weak: 35 } as const;
  const qAvg = f.questions.length
    ? f.questions.reduce((n, q) => n + points[q.rating], 0) / f.questions.length
    : avg;
  const target = Math.round(avg * 0.5 + qAvg * 0.5);
  const overallScore = Math.abs(f.overallScore - target) > 6 ? target : f.overallScore;
  const verdict: InterviewFeedback["verdict"] =
    overallScore >= 85 ? "strong_hire" : overallScore >= 70 ? "hire" : overallScore >= 55 ? "lean_hire" : "no_hire";
  return { ...f, overallScore, verdict };
}

const NOISE_REPLY = /didn'?t catch|in english|could you (say|repeat)|pick up where|let'?s get back|apolog/i;

/**
 * Drop what's almost certainly background audio before scoring: candidate
 * fragments of one or two words, lines mostly in a non-Latin script, and
 * the interviewer's "sorry, I didn't catch that" replies to them.
 */
function withoutNoise(turns: Array<{ role: "interviewer" | "candidate"; text: string; at: string }>) {
  const isNoise = (text: string) => {
    const words = text.split(/\s+/).filter(Boolean);
    const letters = text.replace(/[^\p{L}]/gu, "");
    const latin = letters.replace(/[^A-Za-z]/g, "");
    return words.length <= 2 || (letters.length > 0 && latin.length / letters.length < 0.7) || /^¿|^¡/.test(text.trim());
  };
  const out: typeof turns = [];
  let afterNoise = false;
  for (const t of turns) {
    if (t.role === "candidate") {
      afterNoise = isNoise(t.text);
      if (!afterNoise) out.push(t);
    } else {
      if (!(afterNoise && NOISE_REPLY.test(t.text))) out.push(t);
      afterNoise = false;
    }
  }
  return out;
}
