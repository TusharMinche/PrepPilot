/**
 * Interviews — created from the Practice form, summarised on the Dashboard.
 *
 * Lifecycle: create (scheduled) → start (in_progress, live token) →
 * appendTranscript while talking → end (completed) → feedback in the
 * background. Resume interviews are created here; company rounds are
 * created from their prep (see routers/prep.ts).
 */
import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { and, avg, count, desc, eq, gte, sql } from "drizzle-orm";
import type { Db } from "@/db";
import { CODE_LANGUAGES, interviews, users, type InterviewConfig } from "@/db/schema";
import { createTRPCRouter, protectedProcedure } from "../trpc";
import { after } from "next/server";
import { createLiveToken } from "../interview/live";
import { FEEDBACK_STALE_MS, claimFeedbackJob, generateFeedback } from "../interview/feedback";
import { buildInstructions, buildPlan, isLive, minutesFor, quickPlan } from "../interview/plans";
import { seenProblemSlugs } from "../interview/dsa";
import { LeetcodeError, pickPracticeProblem, userTopics } from "../dsa/leetcode";

type InterviewRow = typeof interviews.$inferSelect;

async function loadOwned(db: Db, userId: string, id: string): Promise<InterviewRow> {
  const row = await db.query.interviews.findFirst({
    where: and(eq(interviews.id, id), eq(interviews.userId, userId)),
  });
  if (!row) throw new TRPCError({ code: "NOT_FOUND", message: "Interview not found." });
  return row;
}

async function finish(db: Db, row: InterviewRow, reason: string) {
  const endedAt = new Date();
  await db
    .update(interviews)
    .set({
      status: "completed",
      endedAt,
      endedReason: reason,
      durationSec: row.startedAt
        ? Math.round((endedAt.getTime() - row.startedAt.getTime()) / 1000)
        : null,
    })
    .where(eq(interviews.id, row.id));
  await queueFeedback(row.id);
}

/** Start feedback generation after the response is sent (no-op if already running/done). */
export async function queueFeedback(id: string) {
  if (await claimFeedbackJob(id)) after(() => generateFeedback(id));
}

/** Cap on stored resume text — plenty for a 1–2 page resume. */
export const MAX_RESUME_CHARS = 20_000;

const createInput = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("resume"),
    role: z.string().trim().min(1, "Enter a role").max(80),
    resumeFileName: z.string().trim().min(1).max(200),
    resumeText: z.string().trim().min(50, "Resume text looks empty").max(MAX_RESUME_CHARS),
  }),
  z.object({
    type: z.literal("dsa"),
    difficulty: z.enum(["easy", "medium", "hard"]),
    leetcodeUsername: z
      .string()
      .trim()
      .max(40)
      .regex(/^[A-Za-z0-9_-]*$/, "Letters, numbers, - and _ only")
      .optional(),
  }),
]);

export const interviewRouter = createTRPCRouter({
  /** Prefill data for the Practice form. */
  me: protectedProcedure.query(({ ctx }) => ({
    leetcodeUsername: ctx.user.leetcodeUsername,
  })),

  create: protectedProcedure.input(createInput).mutation(async ({ ctx, input }) => {
    let config: InterviewConfig;
    let problem = null;
    if (input.type === "dsa") {
      const username = input.leetcodeUsername || null;
      config = { type: "dsa", difficulty: input.difficulty, leetcodeUsername: username };
      // Remember the LeetCode username so the form is prefilled next time.
      if (username !== ctx.user.leetcodeUsername) {
        await ctx.db
          .update(users)
          .set({ leetcodeUsername: username, updatedAt: new Date() })
          .where(eq(users.id, ctx.user.id));
      }
      // Pick the problem now, so the room can show it straight away.
      try {
        const known = username ? await userTopics(ctx.user.id, username) : null;
        problem = await pickPracticeProblem({
          difficulty: input.difficulty,
          known,
          exclude: await seenProblemSlugs(ctx.db, ctx.user.id),
        });
      } catch (err) {
        if (err instanceof LeetcodeError) throw new TRPCError({ code: "BAD_REQUEST", message: err.message });
        console.error("[interview.create] problem", err);
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Couldn't reach LeetCode. Try again." });
      }
    } else {
      config = input;
    }

    const [row] = await ctx.db
      .insert(interviews)
      .values({ userId: ctx.user.id, type: input.type, config, problem })
      .returning({ id: interviews.id });
    return { id: row!.id };
  }),

  /** Autosave the DSA editor. Allowed until the interview ends. */
  saveCode: protectedProcedure
    .input(
      z.object({
        id: z.string().uuid(),
        language: z.enum(CODE_LANGUAGES),
        source: z.string().max(50_000),
        submitted: z.boolean().default(false),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const row = await loadOwned(ctx.db, ctx.user.id, input.id);
      if (row.status === "completed" || row.status === "cancelled") return { saved: false };
      await ctx.db
        .update(interviews)
        .set({
          code: {
            language: input.language,
            source: input.source,
            submittedAt: input.submitted ? new Date().toISOString() : (row.code?.submittedAt ?? null),
          },
        })
        .where(eq(interviews.id, row.id));
      return { saved: true };
    }),

  /** Everything the interview room needs to render before the call starts. */
  get: protectedProcedure
    .input(z.object({ id: z.string().uuid() }))
    .query(async ({ ctx, input }) => {
      const row = await loadOwned(ctx.db, ctx.user.id, input.id);
      return {
        id: row.id,
        type: row.type,
        status: row.status,
        config: row.type === "resume" ? { ...row.config, resumeText: undefined } : row.config,
        transcript: row.transcript,
        startedAt: row.startedAt,
        endedAt: row.endedAt,
        durationSec: row.durationSec,
        minutes: minutesFor(row.config),
        problem: row.problem,
        code: row.code,
        score: row.score,
        feedback: row.feedback,
        feedbackStatus: row.feedbackStatus,
        // A "pending" job older than FEEDBACK_STALE_MS died; the page re-requests it.
        feedbackStale:
          row.feedbackStatus === "pending" &&
          (!row.feedbackRequestedAt || Date.now() - row.feedbackRequestedAt.getTime() > FEEDBACK_STALE_MS),
      };
    }),

  /** Ask for feedback again (first time for older interviews, or after a failure). */
  requestFeedback: protectedProcedure
    .input(z.object({ id: z.string().uuid() }))
    .mutation(async ({ ctx, input }) => {
      const row = await loadOwned(ctx.db, ctx.user.id, input.id);
      if (row.status !== "completed") {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Finish the interview first." });
      }
      await queueFeedback(row.id);
      return { ok: true };
    }),

  /**
   * Build the question plan ahead of time. The room calls this on load so
   * the ~10 s plan generation happens while the candidate reads the lobby,
   * not after they press Start. Safe to call repeatedly.
   */
  prepare: protectedProcedure
    .input(z.object({ id: z.string().uuid() }))
    .mutation(async ({ ctx, input }) => {
      const row = await loadOwned(ctx.db, ctx.user.id, input.id);
      if (row.plan || !isLive(row.config) || row.status !== "scheduled") return { ready: true };
      try {
        const plan = await buildPlan(ctx.db, row);
        await ctx.db
          .update(interviews)
          .set({ plan })
          .where(and(eq(interviews.id, row.id), sql`${interviews.plan} is null`));
        return { ready: true };
      } catch (err) {
        console.error("[interview.prepare]", err);
        return { ready: false }; // start() will try again
      }
    }),

  /**
   * Start (or rejoin) the call: builds the question plan on first start,
   * marks the interview in progress and returns a single-use Gemini Live
   * token with the interviewer's instructions locked in.
   */
  start: protectedProcedure
    .input(z.object({ id: z.string().uuid() }))
    .mutation(async ({ ctx, input }) => {
      const row = await loadOwned(ctx.db, ctx.user.id, input.id);
      if (!isLive(row.config)) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "This round doesn't have a live room yet." });
      }
      if (row.status === "completed" || row.status === "cancelled") {
        throw new TRPCError({ code: "BAD_REQUEST", message: "This interview has already ended." });
      }
      const minutes = minutesFor(row.config);
      if (row.startedAt && Date.now() - row.startedAt.getTime() > (minutes + 5) * 60_000) {
        await finish(ctx.db, row, "time_up");
        throw new TRPCError({ code: "BAD_REQUEST", message: "This interview's time is up." });
      }

      try {
        // Never wait on a text model here: the lobby builds the tailored plan
        // in the background (prepare); if it isn't ready, start from a plan
        // made without any model call.
        const plan = row.plan ?? (await quickPlan(ctx.db, row));
        const instructions = await buildInstructions(ctx.db, row, plan, minutes, ctx.user.name);
        const live = await createLiveToken(instructions, minutes);

        const [updated] = await ctx.db
          .update(interviews)
          .set({ plan, status: "in_progress", startedAt: row.startedAt ?? new Date() })
          .where(eq(interviews.id, row.id))
          .returning({ startedAt: interviews.startedAt });

        return {
          ...live,
          minutes,
          startedAt: updated!.startedAt!,
          // Rejoining after a refresh: the model starts fresh, so tell it
          // where things stand instead of greeting again.
          resumed: row.transcript.length > 0,
          recap: row.transcript
            .slice(-8)
            .map((t) => `${t.role}: ${t.text}`)
            .join("\n"),
        };
      } catch (err) {
        if (err instanceof TRPCError) throw err;
        console.error("[interview.start]", err);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Couldn't start the interviewer. Try again in a moment.",
        });
      }
    }),

  /** Append transcribed turns. Atomic JSONB append, so batches can't clobber each other. */
  appendTranscript: protectedProcedure
    .input(
      z.object({
        id: z.string().uuid(),
        entries: z
          .array(
            z.object({
              role: z.enum(["interviewer", "candidate"]),
              text: z.string().trim().min(1).max(4000),
              at: z.string().datetime(),
            }),
          )
          .min(1)
          .max(20),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const res = await ctx.db
        .update(interviews)
        .set({ transcript: sql`${interviews.transcript} || ${JSON.stringify(input.entries)}::jsonb` })
        .where(
          and(
            eq(interviews.id, input.id),
            eq(interviews.userId, ctx.user.id),
            eq(interviews.status, "in_progress"),
          ),
        )
        .returning({ id: interviews.id });
      return { saved: res.length > 0 };
    }),

  end: protectedProcedure
    .input(
      z.object({
        id: z.string().uuid(),
        reason: z.enum(["user_ended", "interviewer_ended", "time_up", "error"]),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const row = await loadOwned(ctx.db, ctx.user.id, input.id);
      if (row.status !== "in_progress") return { ok: true };
      await finish(ctx.db, row, input.reason);
      return { ok: true };
    }),

  /** Numbers for the Dashboard stat row. */
  stats: protectedProcedure.query(async ({ ctx }) => {
    const mine = eq(interviews.userId, ctx.user.id);
    const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

    const [byType, [completed], [thisWeek]] = await Promise.all([
      ctx.db
        .select({ type: interviews.type, n: count() })
        .from(interviews)
        .where(mine)
        .groupBy(interviews.type),
      ctx.db
        .select({ n: count(), avgScore: avg(interviews.score) })
        .from(interviews)
        .where(and(mine, eq(interviews.status, "completed"))),
      ctx.db
        .select({ n: count() })
        .from(interviews)
        .where(and(mine, gte(interviews.createdAt, weekAgo))),
    ]);

    const typeCounts = { company: 0, resume: 0, dsa: 0 };
    for (const r of byType) typeCounts[r.type] = r.n;

    return {
      total: typeCounts.company + typeCounts.resume + typeCounts.dsa,
      completed: completed?.n ?? 0,
      avgScore: completed?.avgScore == null ? null : Math.round(Number(completed.avgScore)),
      thisWeek: thisWeek?.n ?? 0,
      byType: typeCounts,
    };
  }),

  /** Most recent interviews for the Dashboard list. */
  recent: protectedProcedure
    .input(z.object({ limit: z.number().int().min(1).max(100).default(10) }).default({ limit: 10 }))
    .query(({ ctx, input }) =>
    ctx.db
      .select({
        id: interviews.id,
        type: interviews.type,
        status: interviews.status,
        config: interviews.config,
        score: interviews.score,
        problemTitle: sql<string | null>`${interviews.problem}->>'title'`,
        createdAt: interviews.createdAt,
      })
      .from(interviews)
      .where(eq(interviews.userId, ctx.user.id))
      .orderBy(desc(interviews.createdAt))
      .limit(input.limit),
  ),
});
