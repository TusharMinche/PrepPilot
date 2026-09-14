/**
 * Dashboard stats — everything the /dashboard tiles read plus the sidebar
 * streak footer. All computed on request from existing tables; no cron, no
 * materialization.
 *
 * Procedures:
 *   getStreak          consecutive days ending today OR yesterday where the
 *                      user touched at least one question; also the best-ever
 *                      streak of the past year
 *   getSolvedThisWeek  solves in the ISO week that contains today, plus a
 *                      delta vs the same window one week ago
 *   getReadiness       weighted 0–100 score per PROJECT.md §7. Mock and
 *                      system-design components default to 0 until those
 *                      surfaces exist (so a fresh account isn't nonsensically
 *                      at 60%).
 *   getTodaysPlan      what the "Today's plan" widget shows: today's revision
 *                      count + a handful of unstarted questions from enrolled
 *                      sheets so the user always has a next thing to do.
 */
import { sql } from "drizzle-orm";
import { createTRPCRouter, protectedProcedure } from "../trpc";

const TODAYS_PLAN_NEW_CAP = 5;

const statsRouter = createTRPCRouter({
  /**
   * Streak = longest tail of consecutive dates (in UTC, based on
   * `last_touched_at`) ending on today or yesterday. If neither today nor
   * yesterday has activity, current streak is 0 — one grace day so a late-
   * night session doesn't feel like it "broke" the streak the next morning.
   *
   * Uses the classic gap-and-islands technique: `d - row_number()` produces
   * the same value for consecutive dates, forming an "island". We pick the
   * island whose last date is today or yesterday.
   */
  getStreak: protectedProcedure.query(async ({ ctx }) => {
    const [row] = await ctx.db.execute<{
      current: number;
      best: number;
      last_active: string | null;
    }>(sql`
      WITH days AS (
        SELECT DISTINCT DATE(last_touched_at) AS d
        FROM user_question_progress
        WHERE user_id = ${ctx.user.id}
          AND last_touched_at > NOW() - INTERVAL '365 days'
      ),
      grouped AS (
        SELECT d, (d - (ROW_NUMBER() OVER (ORDER BY d))::int) AS grp
        FROM days
      ),
      islands AS (
        SELECT grp, COUNT(*)::int AS len, MAX(d) AS last_day
        FROM grouped
        GROUP BY grp
      )
      SELECT
        COALESCE((
          SELECT len FROM islands
          WHERE last_day IN (CURRENT_DATE, CURRENT_DATE - 1)
          ORDER BY last_day DESC
          LIMIT 1
        ), 0)::int AS current,
        COALESCE((SELECT MAX(len) FROM islands), 0)::int AS best,
        (SELECT MAX(last_touched_at) FROM user_question_progress
         WHERE user_id = ${ctx.user.id})::text AS last_active
    `);
    return {
      current: Number(row?.current ?? 0),
      best: Number(row?.best ?? 0),
      lastActive: row?.last_active ?? null,
    };
  }),

  /**
   * Solved counts for this ISO week and the previous ISO week, plus a percent
   * delta. Weeks start Monday to match how developers think about "this week."
   * ISO week (`date_trunc('week', …)`) is Monday-anchored in Postgres.
   */
  getSolvedThisWeek: protectedProcedure.query(async ({ ctx }) => {
    const [row] = await ctx.db.execute<{
      this_week: number;
      last_week: number;
    }>(sql`
      SELECT
        COUNT(*) FILTER (
          WHERE solved_at >= date_trunc('week', CURRENT_DATE)
        )::int AS this_week,
        COUNT(*) FILTER (
          WHERE solved_at >= date_trunc('week', CURRENT_DATE) - INTERVAL '7 days'
            AND solved_at <  date_trunc('week', CURRENT_DATE)
        )::int AS last_week
      FROM user_question_progress
      WHERE user_id = ${ctx.user.id}
        AND solved = TRUE
    `);
    const thisWeek = Number(row?.this_week ?? 0);
    const lastWeek = Number(row?.last_week ?? 0);
    // % change is meaningless when the baseline is 0 — surface as absolute delta.
    const deltaPct = lastWeek > 0
      ? Math.round(((thisWeek - lastWeek) / lastWeek) * 100)
      : null;
    return { thisWeek, lastWeek, deltaPct, deltaAbs: thisWeek - lastWeek };
  }),

  /**
   * Total solved across the user's enrolled sheets — cumulative progress.
   * Distinct on question_id so a question that appears in multiple sheets
   * (Two Sum lives in all three) counts once. Denominator is the union of
   * questions across enrolled sheets, also distinct.
   */
  getTotalSolved: protectedProcedure.query(async ({ ctx }) => {
    const [row] = await ctx.db.execute<{
      solved: number;
      total: number;
    }>(sql`
      WITH enrolled_questions AS (
        SELECT DISTINCT sq.question_id
        FROM user_sheets us
        JOIN sheet_questions sq ON sq.sheet_id = us.sheet_id
        WHERE us.user_id = ${ctx.user.id}
      )
      SELECT
        (
          SELECT COUNT(*)::int FROM enrolled_questions eq
          JOIN user_question_progress uqp
            ON uqp.question_id = eq.question_id AND uqp.user_id = ${ctx.user.id}
          WHERE uqp.solved = TRUE
        ) AS solved,
        (SELECT COUNT(*)::int FROM enrolled_questions) AS total
    `);
    const solved = Number(row?.solved ?? 0);
    const total = Number(row?.total ?? 0);
    const pct = total > 0 ? Math.round((solved / total) * 100) : 0;
    return { solved, total, pct };
  }),

  /**
   * "Today's plan": what to actually do right now. Two pieces:
   *  - revisionDue: how many items are on today's revision queue
   *  - nextUp: up to N unstarted questions from any enrolled sheet, easiest
   *            first, so there's always an obvious next step.
   */
  getTodaysPlan: protectedProcedure.query(async ({ ctx }) => {
    // Piggyback on the same rules the revision router uses. Simple COUNT here
    // — the full list stays on /dsa/revise.
    const [countRow] = await ctx.db.execute<{ due: number }>(sql`
      WITH rule1 AS (
        SELECT question_id FROM user_question_progress
        WHERE user_id = ${ctx.user.id}
          AND revise = TRUE
          AND last_touched_at < NOW() - INTERVAL '7 days'
      ),
      rule2 AS (
        SELECT question_id FROM user_question_progress
        WHERE user_id = ${ctx.user.id}
          AND solved = TRUE
          AND solved_at::date BETWEEN CURRENT_DATE - INTERVAL '8 days' AND CURRENT_DATE - INTERVAL '6 days'
      ),
      rule3 AS (
        SELECT question_id FROM user_question_progress
        WHERE user_id = ${ctx.user.id}
          AND solved = TRUE
          AND solved_at::date BETWEEN CURRENT_DATE - INTERVAL '32 days' AND CURRENT_DATE - INTERVAL '28 days'
      )
      SELECT COUNT(DISTINCT question_id)::int AS due
      FROM (SELECT * FROM rule1 UNION ALL SELECT * FROM rule2 UNION ALL SELECT * FROM rule3) u
    `);

    const nextUp = await ctx.db.execute<{
      question_id: string;
      title: string;
      slug: string;
      difficulty: "easy" | "medium" | "hard";
      sheet_slug: string;
      sheet_name: string;
    }>(sql`
      SELECT
        q.id  AS question_id,
        q.title,
        q.slug,
        q.difficulty,
        s.slug AS sheet_slug,
        s.name AS sheet_name
      FROM user_sheets us
      JOIN sheet_questions sq ON sq.sheet_id = us.sheet_id
      JOIN questions q        ON q.id = sq.question_id
      JOIN sheets s           ON s.id = us.sheet_id
      LEFT JOIN user_question_progress uqp
        ON uqp.question_id = q.id AND uqp.user_id = ${ctx.user.id}
      WHERE us.user_id = ${ctx.user.id}
        AND (uqp.solved IS NULL OR uqp.solved = FALSE)
      ORDER BY
        CASE q.difficulty WHEN 'easy' THEN 0 WHEN 'medium' THEN 1 ELSE 2 END ASC,
        sq.order ASC
      LIMIT ${TODAYS_PLAN_NEW_CAP}
    `);

    return {
      revisionDue: Number(countRow?.due ?? 0),
      nextUp: [...nextUp],
    };
  }),
});

export { statsRouter };
