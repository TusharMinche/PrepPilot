/**
 * Mock-session helpers shared by the tRPC router (`routers/mock.ts`) and the
 * streaming route (`app/api/mock/stream/route.ts`).
 *
 * Transcript writes are atomic JSONB appends (`transcript || $entry`) rather
 * than read-modify-write, so a slow AI turn finishing late can't clobber a
 * turn written in between.
 */
import { and, eq, sql } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import type { Db } from "@/db";
import {
  companies,
  mockInterviews,
  questions,
  type MockTranscriptEntry,
} from "@/db/schema";
import { env } from "@/env";
import { completeJson, type Usage } from "../ai";
import {
  feedbackMessages,
  feedbackSchema,
  htmlToText,
  normalizeFeedback,
  statementToText,
  type InterviewContext,
} from "./prompts";
import { labelsFor } from "./topics";
import { textArray, questionTopic } from "./pick-question";

/** Hard cap on candidate turns per session (PRD §8.3). */
export const MAX_TURNS = 50;

export type MockRow = typeof mockInterviews.$inferSelect;

/** Load a session owned by `userId`, or throw NOT_FOUND. */
export async function loadOwnedSession(
  db: Db,
  userId: string,
  sessionId: string,
): Promise<MockRow> {
  const row = await db.query.mockInterviews.findFirst({
    where: and(eq(mockInterviews.id, sessionId), eq(mockInterviews.userId, userId)),
  });
  if (!row) throw new TRPCError({ code: "NOT_FOUND", message: "Mock not found." });
  return row;
}

export function elapsedMin(
  session: Pick<MockRow, "startedAt">,
  now = Date.now(),
): number {
  return session.startedAt ? (now - session.startedAt.getTime()) / 60_000 : 0;
}

export function isPastHardTimeout(session: Pick<MockRow, "startedAt">): boolean {
  return elapsedMin(session) >= env.MOCK_HARD_TIMEOUT_MIN;
}

export function candidateTurns(transcript: MockTranscriptEntry[] | null): number {
  return (transcript ?? []).filter((e) => e.role === "candidate").length;
}

/** Everything the prompts need about a session, in one round-trip. */
export async function loadInterviewContext(
  db: Db,
  session: MockRow,
  candidateName: string | null,
): Promise<InterviewContext> {
  const [q] = session.questionId
    ? await db
        .select({
          title: questions.title,
          difficulty: questions.difficulty,
          tags: questions.tags,
          description: questions.description,
        })
        .from(questions)
        .where(eq(questions.id, session.questionId))
        .limit(1)
    : [];
  const [c] = session.companyId
    ? await db
        .select({ name: companies.name })
        .from(companies)
        .where(eq(companies.id, session.companyId))
        .limit(1)
    : [];

  const stored = q?.description?.trim() ? htmlToText(q.description) : null;
  return {
    candidateName: candidateName?.split(" ")[0] ?? null,
    companyName: c?.name ?? null,
    role: session.role,
    title: q?.title ?? "Unknown problem",
    difficulty: q?.difficulty ?? "medium",
    tags: q?.tags ?? [],
    problemText:
      stored ??
      (session.problemStatement ? statementToText(session.problemStatement) : null),
    durationMin: session.durationMin ?? 30,
  };
}

export async function appendTranscript(
  db: Db,
  sessionId: string,
  entries: MockTranscriptEntry[],
) {
  await db.execute(sql`
    UPDATE mock_interviews
    SET transcript = COALESCE(transcript, '[]'::jsonb) || ${JSON.stringify(entries)}::jsonb
    WHERE id = ${sessionId}
  `);
}

export async function addUsage(db: Db, sessionId: string, usage: Usage) {
  await db.execute(sql`
    UPDATE mock_interviews
    SET usage_tokens_in = usage_tokens_in + ${usage.tokensIn},
        usage_tokens_out = usage_tokens_out + ${usage.tokensOut}
    WHERE id = ${sessionId}
  `);
}

export async function saveCodeSnapshot(
  db: Db,
  sessionId: string,
  code: string | null | undefined,
  language: string | null | undefined,
) {
  if (code === undefined) return;
  await db
    .update(mockInterviews)
    .set({ finalCode: code, language: language ?? null })
    .where(eq(mockInterviews.id, sessionId));
}

/**
 * Score a completed session and persist feedback + weak topics + suggested
 * follow-up questions. Idempotent: a session that already has feedback is
 * returned untouched. Sessions where the candidate never spoke or coded are
 * left without feedback (nothing to score) — the UI explains that.
 */
export async function generateFeedback(
  db: Db,
  session: MockRow,
  candidateName: string | null,
): Promise<MockRow> {
  if (session.feedback) return session;
  const transcript = session.transcript ?? [];
  if (candidateTurns(transcript) === 0 && !session.finalCode?.trim()) return session;

  const ctx = await loadInterviewContext(db, session, candidateName);
  const { data, usage } = await completeJson({
    messages: feedbackMessages(ctx, transcript, {
      code: session.finalCode,
      language: session.language,
    }),
    schema: feedbackSchema,
  });
  const { feedback, overallScore, weakTopics } = normalizeFeedback(data);

  // "Retry a similar question": unsolved enrolled-sheet questions on the weak
  // topics (or this question's topic when none were flagged).
  const topicSlugs = weakTopics.length
    ? weakTopics
    : [session.questionId ? await questionTopic(db, session.questionId) : null].filter(
        (t): t is string => !!t,
      );
  const labels = labelsFor(topicSlugs);
  let suggested: string[] = [];
  if (labels.length) {
    const rows = await db.execute<{ id: string }>(sql`
      SELECT q.id FROM questions q
      LEFT JOIN user_question_progress uqp
        ON uqp.question_id = q.id AND uqp.user_id = ${session.userId}
      WHERE q.tags && ${textArray(labels)}
        AND q.difficulty <> 'easy'
        AND COALESCE(uqp.solved, FALSE) = FALSE
        ${session.questionId ? sql`AND q.id <> ${session.questionId}` : sql``}
        AND (
          NOT EXISTS (SELECT 1 FROM user_sheets WHERE user_id = ${session.userId})
          OR EXISTS (
            SELECT 1 FROM sheet_questions sq
            JOIN user_sheets us ON us.sheet_id = sq.sheet_id
            WHERE sq.question_id = q.id AND us.user_id = ${session.userId}
          )
        )
      ORDER BY random()
      LIMIT 3
    `);
    suggested = [...rows].map((r) => r.id);
  }

  const [updated] = await db
    .update(mockInterviews)
    .set({
      feedback,
      overallScore,
      weakTopics,
      suggestedQuestionIds: suggested,
      usageTokensIn: sql`${mockInterviews.usageTokensIn} + ${usage.tokensIn}`,
      usageTokensOut: sql`${mockInterviews.usageTokensOut} + ${usage.tokensOut}`,
    })
    .where(eq(mockInterviews.id, session.id))
    .returning();
  return updated;
}

/**
 * Push a session's weak topics into the Revise flag (PRD §8.4, with the tag
 * vocabulary fix). Only questions the user has actually solved, in enrolled
 * sheets, not already flagged. Oldest-touched first: rule 1 of the revision
 * queue needs `last_touched_at` 7+ days old, so those surface soonest.
 *
 * Deliberately does NOT bump `last_touched_at` — that would both push the
 * items out of tomorrow's queue for a week and fake a streak day.
 */
export async function flagWeakTopicsForRevision(
  db: Db,
  userId: string,
  weakTopics: string[],
): Promise<number> {
  const labels = labelsFor(weakTopics);
  if (labels.length === 0) return 0;
  const nowIso = new Date().toISOString();
  const rows = await db.execute<{ id: string }>(sql`
    UPDATE user_question_progress
    SET revise = TRUE,
        revise_flagged_at = ${nowIso}::timestamptz,
        updated_at = ${nowIso}::timestamptz
    WHERE id IN (
      SELECT uqp.id
      FROM user_question_progress uqp
      JOIN questions q ON q.id = uqp.question_id
      WHERE uqp.user_id = ${userId}
        AND uqp.solved = TRUE
        AND uqp.revise = FALSE
        AND q.tags && ${textArray(labels)}
        AND EXISTS (
          SELECT 1 FROM sheet_questions sq
          JOIN user_sheets us ON us.sheet_id = sq.sheet_id
          WHERE sq.question_id = q.id AND us.user_id = ${userId}
        )
      ORDER BY uqp.last_touched_at ASC
      LIMIT 20
    )
    RETURNING id
  `);
  return rows.length;
}
