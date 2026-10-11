import { render } from "@react-email/render";
import { sql, eq } from "drizzle-orm";
import * as React from "react";
import { db } from "@/db";
import { users, notifications } from "@/db/schema";
import { env } from "@/env";
import { sendEmail } from "@/server/resend";
import { DailyRevisionEmail } from "@/server/emails/daily-revision";
import { WeeklyReportEmail } from "@/server/emails/weekly-report";
import { getRecentAccepted, LcError } from "@/server/leetcode";
import { questions, sheetQuestions, userSheets, userQuestionProgress } from "@/db/schema";
import { inngest, type UserEmailData, type LeetcodeSyncData } from "./client";

/*
 * Inngest handlers.
 *
 * Cron cadence:
 *   Daily 09:00 UTC  → dailyRevisionCheck fans out to per-user email jobs
 *   Sun 09:00 UTC    → weeklyReportCompose does the same for the Sunday recap
 *
 * We stay in UTC on purpose: users.timezone isn't reliably populated yet, and
 * "09:00 in your zone" needs an hourly cron + per-user check. Deferred until
 * we actually have users spanning multiple zones.
 *
 * Each per-user job is small and independent so retries only re-send that
 * one email, not everyone's.
 */

// ─────────────────────────────────────────────────────────────
// Cron 1 — daily revision reminder
// ─────────────────────────────────────────────────────────────

export const dailyRevisionCheck = inngest.createFunction(
  {
    id: "daily-revision.check",
    name: "Fan out daily revision reminders",
    triggers: [{ cron: "0 9 * * *" }],
  },
  async ({ step }) => {
    // Every user whose prefs allow email + this specific event.
    const recipients = await step.run("load-recipients", async () => {
      const rows = await db.execute<{ id: string }>(sql`
        SELECT id FROM users
        WHERE COALESCE(
          (notification_prefs -> 'email')::boolean, TRUE
        ) = TRUE
        AND COALESCE(
          (notification_prefs -> 'events' -> 'revisionReminder')::boolean, TRUE
        ) = TRUE
      `);
      return [...rows];
    });

    if (recipients.length === 0) return { fanout: 0 };

    // Fan out — one event per user. Inngest will parallelize with backoff.
    await step.sendEvent(
      "fan-out",
      recipients.map((r) => ({
        name: "notifications/user.email" as const,
        data: { userId: r.id, type: "daily_revision" as const },
      })),
    );

    return { fanout: recipients.length };
  },
);

// ─────────────────────────────────────────────────────────────
// Cron 2 — weekly report (Sundays)
// ─────────────────────────────────────────────────────────────

export const weeklyReportCompose = inngest.createFunction(
  {
    id: "weekly-report.compose",
    name: "Fan out weekly reports",
    triggers: [{ cron: "0 9 * * 0" }],
  },
  async ({ step }) => {
    const recipients = await step.run("load-recipients", async () => {
      const rows = await db.execute<{ id: string }>(sql`
        SELECT id FROM users
        WHERE COALESCE(
          (notification_prefs -> 'email')::boolean, TRUE
        ) = TRUE
        AND COALESCE(
          (notification_prefs -> 'events' -> 'weeklyReport')::boolean, TRUE
        ) = TRUE
      `);
      return [...rows];
    });

    if (recipients.length === 0) return { fanout: 0 };

    await step.sendEvent(
      "fan-out",
      recipients.map((r) => ({
        name: "notifications/user.email" as const,
        data: { userId: r.id, type: "weekly_report" as const },
      })),
    );

    return { fanout: recipients.length };
  },
);

// ─────────────────────────────────────────────────────────────
// Per-user email worker (also handles the dev-only "test" type)
// ─────────────────────────────────────────────────────────────

export const sendUserEmail = inngest.createFunction(
  {
    id: "notifications.user-email",
    name: "Compose + send per-user notification email",
    triggers: [{ event: "notifications/user.email" }],
  },
  async ({ event, step }) => {
    const { userId, type } = event.data as UserEmailData;

    const user = await step.run("load-user", async () => {
      const row = await db.query.users.findFirst({
        where: eq(users.id, userId),
      });
      if (!row) throw new Error(`user ${userId} not found`);
      return row;
    });

    const firstName = user.name?.split(" ")[0] ?? "friend";

    // Compose + send inside one step so retries re-run both together —
    // we don't want to double-send if the email succeeds but the DB row fails.
    const result = await step.run(`compose-send-${type}`, async () => {
      if (type === "daily_revision" || type === "test") {
        const items = await loadRevisionItems(userId);
        if (type === "daily_revision" && items.length === 0) {
          return { skipped: "no-items" as const };
        }
        const html = await render(
          React.createElement(DailyRevisionEmail, {
            name: firstName,
            items,
            appUrl: env.APP_URL,
          }),
        );
        const subject =
          type === "test"
            ? "[Test] Your revision queue"
            : items.length === 1
              ? "1 question to revise today"
              : `${items.length} questions to revise today`;
        const res = await sendEmail({ to: user.email, subject, html });
        return { subject, res, kind: "daily_revision" as const };
      }

      if (type === "weekly_report") {
        const stats = await loadWeeklyStats(userId);
        const html = await render(
          React.createElement(WeeklyReportEmail, {
            name: firstName,
            stats,
            appUrl: env.APP_URL,
          }),
        );
        const subject = "Your week in review · PrepPilot";
        const res = await sendEmail({ to: user.email, subject, html });
        return { subject, res, kind: "weekly_report" as const };
      }

      return { skipped: "unknown-type" as const };
    });

    // Record what we sent (for debugging + future in-app notification UI).
    if ("res" in result && result.res.ok) {
      await step.run("record-sent", async () => {
        await db.insert(notifications).values({
          userId,
          channel: "email",
          type: result.kind,
          payload: { subject: result.subject, providerId: result.res.ok ? result.res.id : null },
          sentAt: new Date(),
        });
      });
    }

    return result;
  },
);

// ─────────────────────────────────────────────────────────────
// Data helpers (kept inline so this file is self-contained)
// ─────────────────────────────────────────────────────────────

async function loadRevisionItems(userId: string) {
  const rows = await db.execute<{
    question_id: string;
    title: string;
    difficulty: "easy" | "medium" | "hard";
    rule: "flag" | "week" | "month";
  }>(sql`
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
    deduped AS (
      SELECT DISTINCT ON (question_id) question_id, rule, signal_at
      FROM (SELECT * FROM rule1 UNION ALL SELECT * FROM rule2 UNION ALL SELECT * FROM rule3) u
      ORDER BY question_id, signal_at ASC
    )
    SELECT d.question_id, q.title, q.difficulty, d.rule
    FROM deduped d
    JOIN questions q ON q.id = d.question_id
    ORDER BY d.signal_at ASC
    LIMIT 10
  `);
  return [...rows].map((r) => ({
    questionId: r.question_id,
    title: r.title,
    difficulty: r.difficulty,
    rule: r.rule,
  }));
}

async function loadWeeklyStats(userId: string) {
  const [stats] = await db.execute<{
    solved_this_week: number;
    solved_last_week: number;
    revision_due_today: number;
    current_streak: number;
    best_streak: number;
    total_solved: number;
    total_enrolled: number;
  }>(sql`
    WITH weekly AS (
      SELECT
        COUNT(*) FILTER (WHERE solved_at >= date_trunc('week', CURRENT_DATE))::int AS this_week,
        COUNT(*) FILTER (
          WHERE solved_at >= date_trunc('week', CURRENT_DATE) - INTERVAL '7 days'
            AND solved_at <  date_trunc('week', CURRENT_DATE)
        )::int AS last_week
      FROM user_question_progress
      WHERE user_id = ${userId} AND solved = TRUE
    ),
    days AS (
      SELECT DISTINCT DATE(last_touched_at) AS d
      FROM user_question_progress
      WHERE user_id = ${userId}
        AND last_touched_at > NOW() - INTERVAL '365 days'
    ),
    grouped AS (
      SELECT d, (d - (ROW_NUMBER() OVER (ORDER BY d))::int) AS grp FROM days
    ),
    islands AS (
      SELECT grp, COUNT(*)::int AS len, MAX(d) AS last_day FROM grouped GROUP BY grp
    ),
    enrolled_q AS (
      SELECT DISTINCT sq.question_id FROM user_sheets us
      JOIN sheet_questions sq ON sq.sheet_id = us.sheet_id
      WHERE us.user_id = ${userId}
    ),
    rev1 AS (
      SELECT question_id FROM user_question_progress
      WHERE user_id = ${userId}
        AND revise = TRUE AND last_touched_at < NOW() - INTERVAL '7 days'
    ),
    rev2 AS (
      SELECT question_id FROM user_question_progress
      WHERE user_id = ${userId} AND solved = TRUE
        AND solved_at::date BETWEEN CURRENT_DATE - INTERVAL '8 days' AND CURRENT_DATE - INTERVAL '6 days'
    ),
    rev3 AS (
      SELECT question_id FROM user_question_progress
      WHERE user_id = ${userId} AND solved = TRUE
        AND solved_at::date BETWEEN CURRENT_DATE - INTERVAL '32 days' AND CURRENT_DATE - INTERVAL '28 days'
    )
    SELECT
      (SELECT this_week FROM weekly) AS solved_this_week,
      (SELECT last_week FROM weekly) AS solved_last_week,
      (SELECT COUNT(DISTINCT question_id)::int FROM (SELECT * FROM rev1 UNION ALL SELECT * FROM rev2 UNION ALL SELECT * FROM rev3) u) AS revision_due_today,
      COALESCE((
        SELECT len FROM islands
        WHERE last_day IN (CURRENT_DATE, CURRENT_DATE - 1)
        ORDER BY last_day DESC LIMIT 1
      ), 0)::int AS current_streak,
      COALESCE((SELECT MAX(len) FROM islands), 0)::int AS best_streak,
      (
        SELECT COUNT(*)::int FROM enrolled_q eq
        JOIN user_question_progress uqp
          ON uqp.question_id = eq.question_id AND uqp.user_id = ${userId}
        WHERE uqp.solved = TRUE
      ) AS total_solved,
      (SELECT COUNT(*)::int FROM enrolled_q) AS total_enrolled
  `);

  const thisWeek = Number(stats?.solved_this_week ?? 0);
  const lastWeek = Number(stats?.solved_last_week ?? 0);
  return {
    solvedThisWeek: thisWeek,
    deltaAbs: thisWeek - lastWeek,
    currentStreak: Number(stats?.current_streak ?? 0),
    bestStreak: Number(stats?.best_streak ?? 0),
    totalSolved: Number(stats?.total_solved ?? 0),
    totalEnrolled: Number(stats?.total_enrolled ?? 0),
    revisionDueToday: Number(stats?.revision_due_today ?? 0),
  };
}

// ─────────────────────────────────────────────────────────────
// LeetCode sync — Cron fans out every 15 min; event-driven path lets the
// user kick an on-demand sync (linkUsername, syncNow button).
// Concurrency: 1 per userId so a user clicking Sync Now mid-cron doesn't
// race the periodic job.
// ─────────────────────────────────────────────────────────────

export const leetcodeSyncAll = inngest.createFunction(
  {
    id: "leetcode.sync.all",
    name: "Fan out LeetCode syncs for every linked user",
    triggers: [{ cron: "*/15 * * * *" }],
  },
  async ({ step }) => {
    const linked = await step.run("load-linked-users", async () => {
      const rows = await db.execute<{ id: string }>(sql`
        SELECT id FROM users WHERE leetcode_username IS NOT NULL
      `);
      return [...rows];
    });
    if (linked.length === 0) return { fanout: 0 };
    await step.sendEvent(
      "fan-out",
      linked.map((r) => ({
        name: "leetcode/sync.user" as const,
        data: { userId: r.id },
      })),
    );
    return { fanout: linked.length };
  },
);

export const leetcodeSyncUser = inngest.createFunction(
  {
    id: "leetcode.sync.user",
    name: "Pull recent LC submissions and auto-mark solved",
    triggers: [{ event: "leetcode/sync.user" }],
    concurrency: { limit: 1, key: "event.data.userId" },
  },
  async ({ event, step }) => {
    const { userId } = event.data as LeetcodeSyncData;

    const row = await step.run("load-user", async () => {
      const [u] = await db
        .select({
          id: users.id,
          username: users.leetcodeUsername,
          lastSyncedAt: users.leetcodeLastSyncedAt,
        })
        .from(users)
        .where(eq(users.id, userId));
      return u ?? null;
    });
    if (!row?.username) return { skipped: "no-username" as const };

    const submissions = await step.run("fetch-recent", async () => {
      try {
        return await getRecentAccepted(row.username!, 20);
      } catch (err) {
        if (err instanceof LcError && err.code === "RATE_LIMITED") {
          // Signal the Inngest step retry — short backoff is enough for LC.
          throw err;
        }
        return [] as Awaited<ReturnType<typeof getRecentAccepted>>;
      }
    });
    if (submissions.length === 0) {
      await step.run("stamp-synced", async () => {
        await db
          .update(users)
          .set({ leetcodeLastSyncedAt: new Date() })
          .where(eq(users.id, userId));
      });
      return { newly: 0 };
    }

    // Match submissions against questions the user is enrolled in. We join on
    // slug (which lines up with LC's titleSlug for LC-sourced questions) +
    // require an enrolled-sheet link to avoid auto-solving random problems.
    const newlySolved = await step.run("mark-solved", async () => {
      const slugs = submissions.map((s) => s.titleSlug);

      const matches = await db.execute<{
        question_id: string;
        slug: string;
      }>(sql`
        SELECT DISTINCT q.id AS question_id, q.slug
        FROM questions q
        JOIN sheet_questions sq ON sq.question_id = q.id
        JOIN user_sheets us ON us.sheet_id = sq.sheet_id
        WHERE us.user_id = ${userId}
          AND q.slug = ANY(${slugs}::text[])
      `);
      const bySlug = new Map(submissions.map((s) => [s.titleSlug, s]));

      let newCount = 0;
      for (const m of matches) {
        const sub = bySlug.get(m.slug);
        if (!sub) continue;
        // step.run serializes step outputs to JSON, so `timestamp` arrives as
        // an ISO string even though getRecentAccepted() returns Date. Normalize.
        const nowIso = new Date(sub.timestamp).toISOString();
        // Upsert: if a progress row exists and is already solved, keep its
        // earlier solvedAt (COALESCE); if not solved yet, mark true now.
        const [res] = await db.execute<{ inserted: boolean }>(sql`
          INSERT INTO user_question_progress
            (user_id, question_id, solved, solved_at, last_touched_at)
          VALUES
            (${userId}, ${m.question_id}, TRUE, ${nowIso}::timestamptz, ${nowIso}::timestamptz)
          ON CONFLICT (user_id, question_id) DO UPDATE
            SET solved = TRUE,
                solved_at = COALESCE(user_question_progress.solved_at, ${nowIso}::timestamptz),
                last_touched_at = ${nowIso}::timestamptz,
                updated_at = NOW()
            WHERE user_question_progress.solved = FALSE
          RETURNING (user_question_progress.solved_at = ${nowIso}::timestamptz) AS inserted
        `);
        if (res?.inserted) newCount++;
      }
      return newCount;
    });

    await step.run("stamp-synced", async () => {
      await db
        .update(users)
        .set({ leetcodeLastSyncedAt: new Date() })
        .where(eq(users.id, userId));
    });

    return { newly: newlySolved, total: submissions.length };
  },
);

export const inngestFunctions = [
  dailyRevisionCheck,
  weeklyReportCompose,
  sendUserEmail,
  leetcodeSyncAll,
  leetcodeSyncUser,
];
