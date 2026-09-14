/**
 * DSA tracker procedures. Named `dsa` on the root router.
 *
 * Read paths:
 *   sheet.listAll        — all sheets + is-enrolled flag for the current user
 *   sheet.getBySlug      — one sheet with its steps → lessons tree
 *   lesson.questions     — questions in a lesson with per-user progress joined
 *
 * Write paths:
 *   sheet.enroll / .unenroll
 *   question.setSolved / .setRevise
 *   question.updateNotes
 *
 * All writes are idempotent-safe: `setSolved(true)` twice is a no-op after the
 * first call; toggling to the same value is cheap.
 */
import { z } from "zod";
import { and, asc, eq, sql, desc } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import {
  createTRPCRouter,
  protectedProcedure,
  publicProcedure,
} from "../trpc";
import {
  sheets,
  steps,
  lessons,
  questions,
  sheetQuestions,
  userSheets,
  userQuestionProgress,
} from "@/db/schema";
import { run as runPiston } from "../piston";

const idInput = z.object({ id: z.string().uuid() });
const questionIdInput = z.object({ questionId: z.string().uuid() });

// ─────────────────────────────────────────────────────────────
// Practice-terminal rate limit
//
// Max 5 runs per user per rolling 30s window. In-memory only — fine for the
// single-process dev server; a horizontally-scaled deploy would each keep
// their own window.
// TODO(prod): move rate limit to Redis so it holds across instances.
// ─────────────────────────────────────────────────────────────
const RUN_WINDOW_MS = 30_000;
const RUN_MAX = 5;
const runTimestamps = new Map<string, number[]>();

/** Returns true if the user is within their run budget (and records the run). */
function takeRunToken(userId: string): boolean {
  const now = Date.now();
  const recent = (runTimestamps.get(userId) ?? []).filter(
    (t) => now - t < RUN_WINDOW_MS,
  );
  if (recent.length >= RUN_MAX) {
    runTimestamps.set(userId, recent);
    return false;
  }
  recent.push(now);
  runTimestamps.set(userId, recent);
  return true;
}

const MAX_CODE_CHARS = 20_000;
const MAX_STDIN_CHARS = 5_000;

// ─────────────────────────────────────────────────────────────
// Sheet
// ─────────────────────────────────────────────────────────────

const sheetRouter = createTRPCRouter({
  /**
   * List every curated sheet with the current user's enrollment state and
   * their solved-count for that sheet. One round-trip; cheap enough to run
   * on every DSA landing.
   */
  listAll: protectedProcedure.query(async ({ ctx }) => {
    const rows = await ctx.db.execute<{
      id: string;
      slug: string;
      name: string;
      description: string | null;
      total_questions: number;
      enrolled: boolean;
      solved_count: number;
    }>(sql`
      SELECT
        s.id,
        s.slug,
        s.name,
        s.description,
        (SELECT COUNT(*)::int FROM sheet_questions sq WHERE sq.sheet_id = s.id) AS total_questions,
        EXISTS(SELECT 1 FROM user_sheets us WHERE us.user_id = ${ctx.user.id} AND us.sheet_id = s.id) AS enrolled,
        (
          SELECT COUNT(*)::int
          FROM sheet_questions sq
          JOIN user_question_progress uqp
            ON uqp.question_id = sq.question_id AND uqp.user_id = ${ctx.user.id}
          WHERE sq.sheet_id = s.id AND uqp.solved = TRUE
        ) AS solved_count
      FROM sheets s
      ORDER BY s.name
    `);
    // Convert postgres.js's RowList to a plain array so tRPC's cache typing
    // matches what setData in optimistic updates produces.
    return [...rows];
  }),

  /**
   * Get one sheet + its steps → lessons tree with per-lesson totals.
   * Question rows load on demand from `lesson.questions` so we don't ship
   * 455 problems on the initial page load.
   */
  getBySlug: protectedProcedure
    .input(z.object({ slug: z.string() }))
    .query(async ({ ctx, input }) => {
      const sheet = await ctx.db.query.sheets.findFirst({
        where: eq(sheets.slug, input.slug),
      });
      if (!sheet) throw new TRPCError({ code: "NOT_FOUND" });

      const stepRows = await ctx.db
        .select()
        .from(steps)
        .where(eq(steps.sheetId, sheet.id))
        .orderBy(asc(steps.order));

      const lessonRows = await ctx.db.execute<{
        id: string;
        step_id: string;
        order: number;
        title: string;
        description: string | null;
        total: number;
        solved: number;
      }>(sql`
        SELECT
          l.id, l.step_id, l.order, l.title, l.description,
          (SELECT COUNT(*)::int FROM sheet_questions sq
             WHERE sq.lesson_id = l.id AND sq.sheet_id = ${sheet.id})            AS total,
          (SELECT COUNT(*)::int FROM sheet_questions sq
             JOIN user_question_progress uqp
               ON uqp.question_id = sq.question_id AND uqp.user_id = ${ctx.user.id}
             WHERE sq.lesson_id = l.id AND sq.sheet_id = ${sheet.id} AND uqp.solved = TRUE) AS solved
        FROM lessons l
        JOIN steps st ON st.id = l.step_id
        WHERE st.sheet_id = ${sheet.id}
        ORDER BY st.order ASC, l.order ASC
      `);

      const stepsWithLessons = stepRows.map((step) => ({
        ...step,
        lessons: [...lessonRows].filter((l) => l.step_id === step.id),
      }));
      return { sheet, steps: stepsWithLessons };
    }),

  enroll: protectedProcedure
    .input(idInput)
    .mutation(async ({ ctx, input }) => {
      await ctx.db
        .insert(userSheets)
        .values({ userId: ctx.user.id, sheetId: input.id })
        .onConflictDoNothing();
      return { ok: true };
    }),

  unenroll: protectedProcedure
    .input(idInput)
    .mutation(async ({ ctx, input }) => {
      await ctx.db
        .delete(userSheets)
        .where(
          and(
            eq(userSheets.userId, ctx.user.id),
            eq(userSheets.sheetId, input.id),
          ),
        );
      return { ok: true };
    }),
});

// ─────────────────────────────────────────────────────────────
// Lesson
// ─────────────────────────────────────────────────────────────

const lessonRouter = createTRPCRouter({
  questions: protectedProcedure
    .input(z.object({ lessonId: z.string().uuid(), sheetId: z.string().uuid() }))
    .query(async ({ ctx, input }) => {
      // Left-join user_question_progress so a question with no prior touch
      // still shows up with `solved: false, revise: false`.
      const rows = await ctx.db.execute<{
        question_id: string;
        title: string;
        slug: string;
        difficulty: "easy" | "medium" | "hard";
        tags: string[] | null;
        leetcode_url: string | null;
        gfg_url: string | null;
        takeuforward_url: string | null;
        coding_ninjas_url: string | null;
        article_url: string | null;
        video_url: string | null;
        practice_url: string | null;
        order: number;
        solved: boolean;
        solved_at: Date | null;
        revise: boolean;
        revise_flagged_at: Date | null;
        notes: string | null;
        code_snippet: string | null;
        language: string | null;
        stdin: string | null;
        approach: string | null;
        time_complexity: string | null;
        space_complexity: string | null;
      }>(sql`
        SELECT
          q.id           AS question_id,
          q.title,
          q.slug,
          q.difficulty,
          q.tags,
          q.leetcode_url,
          q.gfg_url,
          q.takeuforward_url,
          q.coding_ninjas_url,
          q.article_url,
          q.video_url,
          q.practice_url,
          sq.order,
          COALESCE(uqp.solved, FALSE)  AS solved,
          uqp.solved_at,
          COALESCE(uqp.revise, FALSE)  AS revise,
          uqp.revise_flagged_at,
          uqp.notes,
          uqp.code_snippet,
          uqp.language,
          uqp.stdin,
          uqp.approach,
          uqp.time_complexity,
          uqp.space_complexity
        FROM sheet_questions sq
        JOIN questions q ON q.id = sq.question_id
        LEFT JOIN user_question_progress uqp
          ON uqp.question_id = q.id AND uqp.user_id = ${ctx.user.id}
        WHERE sq.lesson_id = ${input.lessonId}
          AND sq.sheet_id = ${input.sheetId}
        ORDER BY sq.order ASC
      `);
      return [...rows];
    }),
});

// ─────────────────────────────────────────────────────────────
// Question — upsert-based writes for solved/revise/notes
// ─────────────────────────────────────────────────────────────

/**
 * Upsert a UserQuestionProgress row. Existing progress is preserved and only
 * the passed fields are overwritten. Timestamps are set when their
 * corresponding boolean flips to true.
 */
async function upsertProgress(
  ctx: { db: typeof import("@/db").db; user: { id: string } },
  questionId: string,
  patch: {
    solved?: boolean;
    revise?: boolean;
    notes?: string | null;
    codeSnippet?: string | null;
    language?: string | null;
    stdin?: string | null;
    approach?: string | null;
    timeComplexity?: string | null;
    spaceComplexity?: string | null;
  },
) {
  const now = new Date();
  // Raw sql`` templates skip Drizzle's column-level Date serializer and pass
  // the value straight to postgres.js, which then String()s it into
  // "Sun Sep 06 2026..." (unparseable). Feed ISO explicitly with a cast.
  const nowIso = now.toISOString();

  const insertValues = {
    userId: ctx.user.id,
    questionId,
    solved: patch.solved ?? false,
    solvedAt: patch.solved ? now : null,
    revise: patch.revise ?? false,
    reviseFlaggedAt: patch.revise ? now : null,
    lastTouchedAt: now,
    notes: patch.notes ?? null,
    codeSnippet: patch.codeSnippet ?? null,
    language: patch.language ?? null,
    stdin: patch.stdin ?? null,
    approach: patch.approach ?? null,
    timeComplexity: patch.timeComplexity ?? null,
    spaceComplexity: patch.spaceComplexity ?? null,
  };
  // Only overwrite what the patch specifies — everything else keeps its
  // existing value.
  const setOnConflict: Record<string, unknown> = { lastTouchedAt: now };
  if (patch.solved !== undefined) {
    setOnConflict.solved = patch.solved;
    setOnConflict.solvedAt = patch.solved
      ? sql`COALESCE(${userQuestionProgress.solvedAt}, ${nowIso}::timestamptz)`
      : null;
  }
  if (patch.revise !== undefined) {
    setOnConflict.revise = patch.revise;
    setOnConflict.reviseFlaggedAt = patch.revise
      ? sql`COALESCE(${userQuestionProgress.reviseFlaggedAt}, ${nowIso}::timestamptz)`
      : null;
  }
  if (patch.notes !== undefined) setOnConflict.notes = patch.notes;
  if (patch.codeSnippet !== undefined)
    setOnConflict.codeSnippet = patch.codeSnippet;
  if (patch.language !== undefined) setOnConflict.language = patch.language;
  if (patch.stdin !== undefined) setOnConflict.stdin = patch.stdin;
  if (patch.approach !== undefined) setOnConflict.approach = patch.approach;
  if (patch.timeComplexity !== undefined)
    setOnConflict.timeComplexity = patch.timeComplexity;
  if (patch.spaceComplexity !== undefined)
    setOnConflict.spaceComplexity = patch.spaceComplexity;
  setOnConflict.updatedAt = now;

  await ctx.db
    .insert(userQuestionProgress)
    .values(insertValues)
    .onConflictDoUpdate({
      target: [userQuestionProgress.userId, userQuestionProgress.questionId],
      set: setOnConflict,
    });
}

const questionRouter = createTRPCRouter({
  setSolved: protectedProcedure
    .input(questionIdInput.extend({ solved: z.boolean() }))
    .mutation(async ({ ctx, input }) => {
      await upsertProgress(ctx, input.questionId, { solved: input.solved });
      return { ok: true };
    }),

  setRevise: protectedProcedure
    .input(questionIdInput.extend({ revise: z.boolean() }))
    .mutation(async ({ ctx, input }) => {
      await upsertProgress(ctx, input.questionId, { revise: input.revise });
      return { ok: true };
    }),

  updateNotes: protectedProcedure
    .input(
      questionIdInput.extend({
        notes: z.string().nullable().optional(),
        codeSnippet: z.string().nullable().optional(),
        language: z.string().nullable().optional(),
        stdin: z.string().nullable().optional(),
        approach: z.string().nullable().optional(),
        timeComplexity: z.string().nullable().optional(),
        spaceComplexity: z.string().nullable().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const { questionId, ...rest } = input;
      await upsertProgress(ctx, questionId, rest);
      return { ok: true };
    }),

  /**
   * Execute code in the practice terminal via Piston, then persist the code +
   * stdin + language so the run's inputs survive a reload. Deliberately does
   * NOT touch solved/revise — running is practice, not completion.
   *
   * Never throws for user-code errors (compile/runtime failures come back in
   * `stderr` with `ok: false`). Only guardrail violations throw:
   *   - over the rate limit  → TOO_MANY_REQUESTS
   *   - code/stdin too large → BAD_REQUEST (enforced by zod below)
   * Piston/network failures are swallowed into a soft `{ ok: false }` result.
   */
  runCode: protectedProcedure
    .input(
      questionIdInput.extend({
        language: z.string().min(1),
        code: z.string().max(MAX_CODE_CHARS),
        stdin: z.string().max(MAX_STDIN_CHARS).optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      if (!takeRunToken(ctx.user.id)) {
        throw new TRPCError({
          code: "TOO_MANY_REQUESTS",
          message: "Too many runs — wait a few seconds and try again.",
        });
      }

      // Running implicitly saves the current code + stdin + language so the
      // pad's state is durable. Fire-and-persist before we await Piston so a
      // slow execution still records what the user was working on.
      await upsertProgress(ctx, input.questionId, {
        codeSnippet: input.code,
        language: input.language,
        stdin: input.stdin ?? null,
      });

      try {
        const result = await runPiston({
          language: input.language,
          code: input.code,
          stdin: input.stdin,
        });
        return result;
      } catch (err) {
        // Network / Piston-availability failures: surface as a soft error the
        // UI shows in the output pane + toast, never a thrown RPC.
        const message =
          err instanceof Error ? err.message : "unknown error";
        return {
          stdout: "",
          stderr: `Execution failed: ${message}`,
          exitCode: -1,
          timeMs: 0,
          language: input.language,
          version: "",
          ok: false,
        };
      }
    }),

  /**
   * Read a question's stored problem statement + the platform links the
   * practice page needs. Pure DB read — descriptions are populated offline by
   * `pnpm db:import-descriptions`; nothing here ever hits the network.
   */
  getDescription: protectedProcedure
    .input(questionIdInput)
    .query(async ({ ctx, input }) => {
      const rows = await ctx.db
        .select({
          description: questions.description,
          title: questions.title,
          difficulty: questions.difficulty,
          tags: questions.tags,
          leetcodeUrl: questions.leetcodeUrl,
          gfgUrl: questions.gfgUrl,
          codingNinjasUrl: questions.codingNinjasUrl,
          articleUrl: questions.articleUrl,
        })
        .from(questions)
        .where(eq(questions.id, input.questionId))
        .limit(1);
      if (rows.length === 0) throw new TRPCError({ code: "NOT_FOUND" });
      const r = rows[0];
      const hasDescription = !!r.description && r.description.trim().length > 0;
      return {
        html: r.description,
        hasDescription,
        title: r.title,
        difficulty: r.difficulty,
        tags: r.tags,
        leetcodeUrl: r.leetcodeUrl,
        gfgUrl: r.gfgUrl,
        codingNinjasUrl: r.codingNinjasUrl,
        articleUrl: r.articleUrl,
      };
    }),

  /**
   * Question meta + this user's progress + the enclosing sheet/lesson, used by
   * the fullscreen practice page to mount the terminal (needs lessonId/sheetId
   * for cache invalidation) and wire the Back link (needs the sheet slug).
   */
  getById: protectedProcedure
    .input(questionIdInput)
    .query(async ({ ctx, input }) => {
      const qRows = await ctx.db
        .select({
          id: questions.id,
          title: questions.title,
          slug: questions.slug,
          difficulty: questions.difficulty,
        })
        .from(questions)
        .where(eq(questions.id, input.questionId))
        .limit(1);
      if (qRows.length === 0) throw new TRPCError({ code: "NOT_FOUND" });
      const q = qRows[0];

      const progressRows = await ctx.db
        .select({
          solved: userQuestionProgress.solved,
          revise: userQuestionProgress.revise,
          codeSnippet: userQuestionProgress.codeSnippet,
          language: userQuestionProgress.language,
          stdin: userQuestionProgress.stdin,
        })
        .from(userQuestionProgress)
        .where(
          and(
            eq(userQuestionProgress.userId, ctx.user.id),
            eq(userQuestionProgress.questionId, input.questionId),
          ),
        )
        .limit(1);
      const p = progressRows[0];

      // First sheet this question belongs to — drives the Back link. A
      // question can appear in several sheets; any one is a fine destination.
      const linkRows = await ctx.db
        .select({
          sheetId: sheetQuestions.sheetId,
          lessonId: sheetQuestions.lessonId,
          sheetSlug: sheets.slug,
        })
        .from(sheetQuestions)
        .innerJoin(sheets, eq(sheets.id, sheetQuestions.sheetId))
        .where(eq(sheetQuestions.questionId, input.questionId))
        .limit(1);
      const link = linkRows[0] ?? null;

      return {
        questionId: q.id,
        title: q.title,
        slug: q.slug,
        difficulty: q.difficulty,
        solved: p?.solved ?? false,
        revise: p?.revise ?? false,
        codeSnippet: p?.codeSnippet ?? null,
        language: p?.language ?? null,
        stdin: p?.stdin ?? null,
        sheetId: link?.sheetId ?? null,
        lessonId: link?.lessonId ?? null,
        sheetSlug: link?.sheetSlug ?? null,
      };
    }),
});

// ─────────────────────────────────────────────────────────────
// Revision — surfaces today's queue via three time-based rules
// (see PROJECT.md §7). Computed on request, no materialization:
//   Rule 1 (flag)  revise=true AND last_touched_at < now - 7d
//   Rule 2 (week)  solved 6–8 days ago
//   Rule 3 (month) solved 28–32 days ago
// Deduped by question_id (earliest signal wins), oldest first, capped at 10.
// ─────────────────────────────────────────────────────────────

const REVISION_CAP = 10;

/**
 * Shared CTE that produces the deduped set of due question_ids for a user.
 * Sourced from three rule branches; DISTINCT ON keeps the earliest signal
 * per question so a re-triggered rule doesn't crowd out an older one.
 */
function dueQuestionsCte(userId: string) {
  return sql`
    WITH rule1 AS (
      SELECT question_id, 'flag'::text AS rule, revise_flagged_at AS signal_at
      FROM user_question_progress
      WHERE user_id = ${userId}
        AND revise = TRUE
        AND last_touched_at < NOW() - INTERVAL '7 days'
    ),
    rule2 AS (
      SELECT question_id, 'week'::text AS rule, solved_at AS signal_at
      FROM user_question_progress
      WHERE user_id = ${userId}
        AND solved = TRUE
        AND solved_at::date BETWEEN CURRENT_DATE - INTERVAL '8 days' AND CURRENT_DATE - INTERVAL '6 days'
    ),
    rule3 AS (
      SELECT question_id, 'month'::text AS rule, solved_at AS signal_at
      FROM user_question_progress
      WHERE user_id = ${userId}
        AND solved = TRUE
        AND solved_at::date BETWEEN CURRENT_DATE - INTERVAL '32 days' AND CURRENT_DATE - INTERVAL '28 days'
    ),
    all_rules AS (
      SELECT * FROM rule1 UNION ALL SELECT * FROM rule2 UNION ALL SELECT * FROM rule3
    ),
    deduped AS (
      SELECT DISTINCT ON (question_id) question_id, rule, signal_at
      FROM all_rules
      ORDER BY question_id, signal_at ASC
    )
  `;
}

const revisionRouter = createTRPCRouter({
  /**
   * Cheap COUNT for badges (sidebar, dashboard). Capped at the display cap so
   * "10+" callers can distinguish exactly-10 from more-than-10.
   */
  getCount: protectedProcedure.query(async ({ ctx }) => {
    const cte = dueQuestionsCte(ctx.user.id);
    const [row] = await ctx.db.execute<{ count: number }>(sql`
      ${cte}
      SELECT COUNT(*)::int AS count FROM deduped
    `);
    return { count: Number(row?.count ?? 0), cap: REVISION_CAP };
  }),

  /**
   * Full list of up to REVISION_CAP items for the /dsa/revise route. Each row
   * carries question meta + which rule fired + how long ago so the UI can say
   * "solved 7 days ago" without recomputing on the client.
   */
  getToday: protectedProcedure.query(async ({ ctx }) => {
    const cte = dueQuestionsCte(ctx.user.id);
    const rows = await ctx.db.execute<{
      question_id: string;
      title: string;
      slug: string;
      difficulty: "easy" | "medium" | "hard";
      tags: string[] | null;
      leetcode_url: string | null;
      gfg_url: string | null;
      coding_ninjas_url: string | null;
      rule: "flag" | "week" | "month";
      signal_at: Date;
      solved: boolean;
      revise: boolean;
      // Sheet slug for a "back to sheet" link when the user finishes revising.
      sheet_slug: string | null;
    }>(sql`
      ${cte}
      SELECT
        d.question_id,
        q.title,
        q.slug,
        q.difficulty,
        q.tags,
        q.leetcode_url,
        q.gfg_url,
        q.coding_ninjas_url,
        d.rule,
        d.signal_at,
        uqp.solved,
        uqp.revise,
        (
          SELECT s.slug FROM sheet_questions sq
          JOIN sheets s ON s.id = sq.sheet_id
          WHERE sq.question_id = d.question_id
          ORDER BY s.name ASC
          LIMIT 1
        ) AS sheet_slug
      FROM deduped d
      JOIN questions q ON q.id = d.question_id
      JOIN user_question_progress uqp
        ON uqp.question_id = d.question_id AND uqp.user_id = ${ctx.user.id}
      ORDER BY d.signal_at ASC
      LIMIT ${REVISION_CAP}
    `);
    return [...rows];
  }),
});

export const dsaRouter = createTRPCRouter({
  sheet: sheetRouter,
  lesson: lessonRouter,
  question: questionRouter,
  revision: revisionRouter,
});
