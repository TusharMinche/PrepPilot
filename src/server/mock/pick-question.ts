/**
 * Question selection for a mock (PRD §5). Two modes:
 *
 * Company-mode
 *   1. `company_questions` rows for (company, role) → weight by
 *      frequency × recency, prefer questions this user hasn't solved.
 *   2. Fallback (no seed yet — true for every company today): a Medium/Hard
 *      from the user's enrolled sheets, not solved in the last 14 days,
 *      boosted when its topics match the company's typical style.
 *
 * Progress-based mode
 *   Pool of questions the user has touched, weighted:
 *     solved ≤14d → 3 · solved ≤30d → 2 · revise-flagged → +2 ·
 *     on a topic with 3+ studied questions → +1 (stands in for the PRD's
 *     "3+ attempts", which has no data — `attempts` is never written)
 *   plus 1–2 untouched "adjacent gap" questions sharing a tag with the
 *   user's top topics. One pick, weight-proportional.
 *
 * Every mode skips questions used in the user's last few mocks, and only
 * considers questions with at least one real DSA topic tag (so Striver's
 * "Learn the basics" I/O exercises never show up as interview problems).
 */
import { sql, type SQL } from "drizzle-orm";
import type { Db } from "@/db";
import { TOPIC_LABELS, labelsFor, slugsForLabel, type TopicSlug } from "./topics";

export type PickReason =
  "company-pool" | "company-fallback" | "progress-recent" | "progress-gap" | "retry";

export type PickResult = {
  questionId: string;
  reason: PickReason;
  /** Canonical topic slug for display ("Progress mock · Graph"). */
  topic: string | null;
};

const RECENT_MOCK_EXCLUDE = 5;

/**
 * Rough per-company topic affinity for the fallback picker. A heuristic, not
 * data — Phase C (hand-curated company_questions) replaces it.
 */
const COMPANY_TOPICS: Record<string, TopicSlug[]> = {
  google: ["graph", "dp", "tree", "string"],
  amazon: ["array", "tree", "heap", "graph", "hash-map"],
  meta: ["array", "string", "tree", "graph", "two-pointer", "hash-map"],
  microsoft: ["array", "string", "linked-list", "tree", "dp"],
  apple: ["array", "string", "linked-list", "tree"],
  netflix: ["hash-map", "heap", "intervals", "array"],
  uber: ["graph", "heap", "intervals", "dp"],
  stripe: ["hash-map", "string", "intervals", "array"],
  airbnb: ["string", "backtracking", "graph", "dp"],
  coinbase: ["hash-map", "heap", "array", "string"],
  databricks: ["graph", "heap", "dp", "binary-search"],
  nvidia: ["bit-manipulation", "array", "math", "dp"],
};

const ALL_TOPIC_LABELS = labelsFor(Object.keys(TOPIC_LABELS));

/** `ARRAY['a','b']::text[]` — drizzle expands bare arrays into `(…)` lists. */
export function textArray(values: readonly string[]): SQL {
  if (values.length === 0) return sql`ARRAY[]::text[]`;
  return sql`ARRAY[${sql.join(
    values.map((v) => sql`${v}`),
    sql`, `,
  )}]::text[]`;
}

function inEnrolledSheets(userId: string): SQL {
  // No enrollments → fall back to the whole question bank.
  return sql`(
    NOT EXISTS (SELECT 1 FROM user_sheets WHERE user_id = ${userId})
    OR EXISTS (
      SELECT 1 FROM sheet_questions sq
      JOIN user_sheets us ON us.sheet_id = sq.sheet_id
      WHERE sq.question_id = q.id AND us.user_id = ${userId}
    )
  )`;
}

function notRecentlyMocked(userId: string): SQL {
  return sql`q.id NOT IN (
    SELECT question_id FROM mock_interviews
    WHERE user_id = ${userId} AND question_id IS NOT NULL
    ORDER BY created_at DESC
    LIMIT ${RECENT_MOCK_EXCLUDE}
  )`;
}

function weightedPick<T extends { weight: number }>(items: T[]): T | null {
  const total = items.reduce((s, i) => s + Math.max(0, i.weight), 0);
  if (total <= 0) return null;
  let r = Math.random() * total;
  for (const i of items) {
    r -= Math.max(0, i.weight);
    if (r <= 0) return i;
  }
  return items[items.length - 1] ?? null;
}

/** First canonical topic among a question's tags, for display. */
function primaryTopic(tags: string[] | null): string | null {
  for (const t of tags ?? []) {
    const slugs = slugsForLabel(t);
    if (slugs.length) return slugs[0];
  }
  return null;
}

type Candidate = {
  id: string;
  tags: string[] | null;
  difficulty: "easy" | "medium" | "hard";
  has_desc: boolean;
};

// ── Company-mode ─────────────────────────────────────────────────

export async function pickCompanyQuestion(
  db: Db,
  userId: string,
  company: { id: string; slug: string },
  role: string,
): Promise<PickResult | null> {
  const year = new Date().getUTCFullYear();

  // 1. Seeded company pool.
  const pool = await db.execute<
    Candidate & { frequency: number; asked_year: number | null; solved: boolean }
  >(sql`
    SELECT q.id, q.tags, q.difficulty,
      (q.description IS NOT NULL AND length(trim(q.description)) > 0) AS has_desc,
      cq.frequency, cq.asked_year,
      COALESCE(uqp.solved, FALSE) AS solved
    FROM company_questions cq
    JOIN questions q ON q.id = cq.question_id
    LEFT JOIN user_question_progress uqp
      ON uqp.question_id = q.id AND uqp.user_id = ${userId}
    WHERE cq.company_id = ${company.id}
      AND (cq.role = ${role} OR cq.role IS NULL)
      AND ${notRecentlyMocked(userId)}
  `);
  if (pool.length > 0) {
    const pick = weightedPick(
      [...pool].map((r) => {
        const age = r.asked_year ? Math.max(0, year - r.asked_year) : 3;
        const recency = Math.max(0.3, 1 - age * 0.15);
        return { ...r, weight: r.frequency * recency * (r.solved ? 1 : 2) };
      }),
    );
    if (pick) {
      return {
        questionId: pick.id,
        reason: "company-pool",
        topic: primaryTopic(pick.tags),
      };
    }
  }

  // 3. Fallback — enrolled-sheet Medium/Hard with company-style boost.
  const rows = await db.execute<Candidate & { solved: boolean }>(sql`
    SELECT q.id, q.tags, q.difficulty,
      (q.description IS NOT NULL AND length(trim(q.description)) > 0) AS has_desc,
      COALESCE(uqp.solved, FALSE) AS solved
    FROM questions q
    LEFT JOIN user_question_progress uqp
      ON uqp.question_id = q.id AND uqp.user_id = ${userId}
    WHERE q.difficulty IN ('medium', 'hard')
      AND q.tags && ${textArray(ALL_TOPIC_LABELS)}
      AND q.title NOT ILIKE '%introduction%'
      AND (uqp.solved_at IS NULL OR uqp.solved_at < NOW() - INTERVAL '14 days')
      AND ${inEnrolledSheets(userId)}
      AND ${notRecentlyMocked(userId)}
  `);
  const affinity = new Set(labelsFor(COMPANY_TOPICS[company.slug] ?? []));
  const pick = weightedPick(
    [...rows].map((r) => {
      let weight = 1;
      if ((r.tags ?? []).some((t) => affinity.has(t))) weight *= 3;
      if (!r.solved) weight *= 1.5; // prefer unseen
      if (r.has_desc) weight *= 1.5; // a stored statement reads better
      if (role === "senior" && r.difficulty === "hard") weight *= 1.5;
      if (role === "sde1" && r.difficulty === "hard") weight *= 0.5;
      return { ...r, weight };
    }),
  );
  return pick
    ? {
        questionId: pick.id,
        reason: "company-fallback",
        topic: primaryTopic(pick.tags),
      }
    : null;
}

// ── Progress-based mode ──────────────────────────────────────────

export async function pickProgressQuestion(
  db: Db,
  userId: string,
): Promise<PickResult | null> {
  const studied = await db.execute<
    Candidate & {
      solved: boolean;
      revise: boolean;
      solved_days_ago: number | null;
    }
  >(sql`
    SELECT q.id, q.tags, q.difficulty,
      (q.description IS NOT NULL AND length(trim(q.description)) > 0) AS has_desc,
      uqp.solved, uqp.revise,
      EXTRACT(EPOCH FROM (NOW() - uqp.solved_at)) / 86400 AS solved_days_ago
    FROM user_question_progress uqp
    JOIN questions q ON q.id = uqp.question_id
    WHERE uqp.user_id = ${userId}
      AND (uqp.solved = TRUE OR uqp.revise = TRUE)
      AND q.tags && ${textArray(ALL_TOPIC_LABELS)}
      AND q.title NOT ILIKE '%introduction%'
  `);
  if (studied.length === 0) return null;

  // Topic familiarity: how many studied questions carry each mapped label.
  const labelCount = new Map<string, number>();
  for (const r of studied) {
    for (const t of r.tags ?? []) {
      if (ALL_TOPIC_LABELS.includes(t)) labelCount.set(t, (labelCount.get(t) ?? 0) + 1);
    }
  }

  const recentlyMocked = new Set(
    [
      ...(await db.execute<{ question_id: string }>(sql`
        SELECT question_id FROM mock_interviews
        WHERE user_id = ${userId} AND question_id IS NOT NULL
        ORDER BY created_at DESC
        LIMIT ${RECENT_MOCK_EXCLUDE}
      `)),
    ].map((r) => r.question_id),
  );

  const labelWeight = new Map<string, number>();
  const pool: Array<{
    id: string;
    tags: string[] | null;
    weight: number;
    reason: PickReason;
  }> = [];
  for (const r of studied) {
    const days = r.solved_days_ago == null ? null : Number(r.solved_days_ago);
    let weight = 0;
    if (r.solved && days != null && days <= 14) weight += 3;
    else if (r.solved && days != null && days <= 30) weight += 2;
    else if (r.solved) weight += 0.5; // older solves stay in, quietly
    if (r.revise) weight += 2;
    if ((r.tags ?? []).some((t) => (labelCount.get(t) ?? 0) >= 3)) weight += 1;
    if (r.difficulty === "easy") weight *= 0.5;

    for (const t of r.tags ?? []) {
      if (ALL_TOPIC_LABELS.includes(t))
        labelWeight.set(t, (labelWeight.get(t) ?? 0) + weight);
    }
    if (!recentlyMocked.has(r.id)) {
      pool.push({ id: r.id, tags: r.tags, weight, reason: "progress-recent" });
    }
  }

  // Adjacent-gap injection: untouched questions sharing a tag with the
  // user's top-3 topics by weight.
  const topLabels = [...labelWeight.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([l]) => l);
  if (topLabels.length > 0) {
    const gaps = await db.execute<Candidate>(sql`
      SELECT q.id, q.tags, q.difficulty,
        (q.description IS NOT NULL AND length(trim(q.description)) > 0) AS has_desc
      FROM questions q
      WHERE q.tags && ${textArray(topLabels)}
        AND q.title NOT ILIKE '%introduction%'
        AND q.difficulty <> 'easy'
        AND NOT EXISTS (
          SELECT 1 FROM user_question_progress uqp
          WHERE uqp.question_id = q.id AND uqp.user_id = ${userId}
            AND (uqp.solved = TRUE OR uqp.revise = TRUE)
        )
        AND ${inEnrolledSheets(userId)}
        AND ${notRecentlyMocked(userId)}
      ORDER BY random()
      LIMIT 2
    `);
    for (const g of gaps) {
      pool.push({ id: g.id, tags: g.tags, weight: 2, reason: "progress-gap" });
    }
  }

  const pick = weightedPick(pool);
  return pick
    ? { questionId: pick.id, reason: pick.reason, topic: primaryTopic(pick.tags) }
    : null;
}

export async function questionTopic(
  db: Db,
  questionId: string,
): Promise<string | null> {
  const [row] = await db.execute<{ tags: string[] | null }>(
    sql`SELECT tags FROM questions WHERE id = ${questionId}`,
  );
  return primaryTopic(row?.tags ?? null);
}
