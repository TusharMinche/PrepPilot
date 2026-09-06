/**
 * PrepPilot seed script — populates Sheets, Steps, Lessons, Questions,
 * SheetQuestions and Companies from vendored JSON in `./data`.
 *
 *   pnpm db:seed
 *
 * Fully idempotent. Re-running produces the same DB state, not duplicates.
 * Cross-sheet dedupe is by `question.slug` (LeetCode slug when available,
 * else a slugified title). Platform URLs (leetcode / gfg / youtube / …)
 * are merge-upserted: whichever sheet fills a URL first wins, and later
 * sheets fill in blanks without overwriting.
 *
 * The seed reads ONLY from `src/scripts/data/*.json`; it never hits the
 * network. Refresh those files via the one-shot scraper in `./scrape/`.
 */
import { config as loadEnv } from "dotenv";
// Load env exactly the way `drizzle.config.ts` does: .env.local first
// (Next.js dev), then .env for CI / overrides. Must happen before any
// module that reads DATABASE_URL.
loadEnv({ path: ".env.local" });
loadEnv({ path: ".env" });

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { drizzle } from "drizzle-orm/postgres-js";
import { sql } from "drizzle-orm";
import postgres from "postgres";
import * as schema from "@/db/schema";
import {
  sheets,
  steps,
  lessons,
  questions,
  sheetQuestions,
  companies,
} from "@/db/schema";

// ─────────────────────────────────────────────────────────────
// Types for the vendored payloads
// ─────────────────────────────────────────────────────────────

type StriverTopic = {
  id: string;
  sl_no: number;
  question_title: string;
  post_link: string | null;
  yt_link: string | null;
  plus_link: string | null;
  editorial_link: string | null;
  lc_link: string | null;
  difficulty: number | null;
  ques_topic: string | null; // JSON-encoded string
};
type StriverSubStep = {
  sub_step_no: number;
  sub_step_title: string;
  topics: StriverTopic[];
};
type StriverStep = {
  step_no: number;
  step_title: string;
  sub_steps: StriverSubStep[];
};

type NeetCodeRow = {
  problem: string;
  pattern: string;
  link: string; // "two-sum/"
  video?: string;
  difficulty: "Easy" | "Medium" | "Hard";
  neetcode150?: boolean;
  blind75?: boolean;
};

type Difficulty = "easy" | "medium" | "hard";

// ─────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────

const DATA_DIR = resolve(process.cwd(), "src/scripts/data");

function readJson<T>(name: string): T {
  return JSON.parse(readFileSync(resolve(DATA_DIR, name), "utf8")) as T;
}

/** kebab-case a title, safe as a natural key. */
function slugify(input: string): string {
  return input
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^\w\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 128);
}

/** LeetCode URL → the trailing slug, e.g. `two-sum`. Returns null on miss. */
function lcSlugFromUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  const m = url.match(/leetcode\.com\/problems\/([a-z0-9-]+)/i);
  return m ? m[1].toLowerCase() : null;
}

function ncDifficulty(d: NeetCodeRow["difficulty"]): Difficulty {
  return d.toLowerCase() as Difficulty;
}

/**
 * Striver's own scale is 0/1/2; there are no 3s in the payload. Empirically
 * that maps to easy/medium/hard (0=131 rows, 1=187, 2=136 in the fetched
 * snapshot — consistent with easy < medium < hard). A null slot is treated
 * as medium since the schema forbids null difficulty.
 */
function striverDifficulty(d: number | null): Difficulty {
  if (d === 0) return "easy";
  if (d === 2) return "hard";
  return "medium";
}

/** Parse Striver's double-encoded `ques_topic` into a flat list of tag labels. */
function parseStriverTags(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as Array<{ label?: string }>;
    return parsed.map((t) => t.label).filter((s): s is string => Boolean(s));
  } catch {
    return [];
  }
}

// ─────────────────────────────────────────────────────────────
// Question upsert — canonical row per slug, merge URLs non-destructively.
// COALESCE keeps whatever we already stored; only fills blanks.
// ─────────────────────────────────────────────────────────────

type QuestionInput = {
  slug: string;
  title: string;
  difficulty: Difficulty;
  tags?: string[];
  leetcodeUrl?: string | null;
  gfgUrl?: string | null;
  takeUForwardUrl?: string | null;
  codingNinjasUrl?: string | null;
  articleUrl?: string | null;
  videoUrl?: string | null;
  practiceUrl?: string | null;
};

async function upsertQuestion(
  db: ReturnType<typeof drizzle<typeof schema>>,
  q: QuestionInput,
): Promise<string> {
  const [row] = await db
    .insert(questions)
    .values({
      slug: q.slug,
      title: q.title,
      difficulty: q.difficulty,
      tags: q.tags ?? [],
      leetcodeUrl: q.leetcodeUrl ?? null,
      gfgUrl: q.gfgUrl ?? null,
      takeUForwardUrl: q.takeUForwardUrl ?? null,
      codingNinjasUrl: q.codingNinjasUrl ?? null,
      articleUrl: q.articleUrl ?? null,
      videoUrl: q.videoUrl ?? null,
      practiceUrl: q.practiceUrl ?? null,
    })
    .onConflictDoUpdate({
      target: questions.slug,
      set: {
        // Title/difficulty are stable per slug; leave them alone on conflict
        // so the first insert wins (avoids Striver overwriting NeetCode's
        // canonical LC difficulty with his teaching-order label).
        leetcodeUrl: sql`COALESCE(${questions.leetcodeUrl}, EXCLUDED.leetcode_url)`,
        gfgUrl: sql`COALESCE(${questions.gfgUrl}, EXCLUDED.gfg_url)`,
        takeUForwardUrl: sql`COALESCE(${questions.takeUForwardUrl}, EXCLUDED.takeuforward_url)`,
        codingNinjasUrl: sql`COALESCE(${questions.codingNinjasUrl}, EXCLUDED.coding_ninjas_url)`,
        articleUrl: sql`COALESCE(${questions.articleUrl}, EXCLUDED.article_url)`,
        videoUrl: sql`COALESCE(${questions.videoUrl}, EXCLUDED.video_url)`,
        practiceUrl: sql`COALESCE(${questions.practiceUrl}, EXCLUDED.practice_url)`,
      },
    })
    .returning({ id: questions.id });
  return row.id;
}

// ─────────────────────────────────────────────────────────────
// Sheet / Step / Lesson upserts — natural keys are (slug), (sheetId, order),
// (stepId, order). Titles CAN change on re-seed if the upstream renamed a
// section, so we DO update those.
// ─────────────────────────────────────────────────────────────

async function upsertSheet(
  db: ReturnType<typeof drizzle<typeof schema>>,
  s: { slug: string; name: string; source: string; description: string },
): Promise<string> {
  const [row] = await db
    .insert(sheets)
    .values({ ...s, isCurated: true })
    .onConflictDoUpdate({
      target: sheets.slug,
      set: { name: s.name, source: s.source, description: s.description },
    })
    .returning({ id: sheets.id });
  return row.id;
}

async function upsertStep(
  db: ReturnType<typeof drizzle<typeof schema>>,
  s: { sheetId: string; order: number; title: string; description?: string | null },
): Promise<string> {
  const [row] = await db
    .insert(steps)
    .values(s)
    .onConflictDoUpdate({
      target: [steps.sheetId, steps.order],
      set: { title: s.title, description: s.description ?? null },
    })
    .returning({ id: steps.id });
  return row.id;
}

async function upsertLesson(
  db: ReturnType<typeof drizzle<typeof schema>>,
  l: { stepId: string; order: number; title: string; description?: string | null },
): Promise<string> {
  const [row] = await db
    .insert(lessons)
    .values(l)
    .onConflictDoUpdate({
      target: [lessons.stepId, lessons.order],
      set: { title: l.title, description: l.description ?? null },
    })
    .returning({ id: lessons.id });
  return row.id;
}

async function linkSheetQuestion(
  db: ReturnType<typeof drizzle<typeof schema>>,
  link: { sheetId: string; lessonId: string; questionId: string; order: number },
): Promise<void> {
  // PK is (sheetId, questionId). If the same question later moves to a
  // different lesson in the source, update the mapping in place.
  await db
    .insert(sheetQuestions)
    .values(link)
    .onConflictDoUpdate({
      target: [sheetQuestions.sheetId, sheetQuestions.questionId],
      set: { lessonId: link.lessonId, order: link.order },
    });
}

// ─────────────────────────────────────────────────────────────
// Striver A2Z
// ─────────────────────────────────────────────────────────────

async function seedStriver(
  db: ReturnType<typeof drizzle<typeof schema>>,
): Promise<{ steps: number; lessons: number; questions: number }> {
  const data = readJson<StriverStep[]>("striver-a2z-raw.json");

  const sheetId = await upsertSheet(db, {
    slug: "striver-a2z",
    name: "Striver A2Z DSA Sheet",
    source: "https://takeuforward.org/strivers-a2z-dsa-course/strivers-a2z-dsa-course-sheet-2",
    description:
      "455 questions across 18 steps — the takeuforward.org A-to-Z DSA path.",
  });

  let stepCount = 0;
  let lessonCount = 0;
  let qCount = 0;

  // Striver deliberately lists ~19 LC problems twice (iterative vs recursive
  // Reverse-LL; DP form of Buy/Sell Stock; etc.) as separate learning items.
  // Keep the first occurrence on the canonical LC slug — that's the one that
  // dedupes with NeetCode — and give later duplicates a Striver-specific
  // suffix so we don't lose sheet rows.
  const seenSlugs = new Set<string>();

  for (const step of data) {
    const stepId = await upsertStep(db, {
      sheetId,
      order: step.step_no,
      title: step.step_title,
    });
    stepCount++;

    for (const sub of step.sub_steps) {
      const lessonId = await upsertLesson(db, {
        stepId,
        order: sub.sub_step_no,
        title: sub.sub_step_title,
      });
      lessonCount++;

      for (const topic of sub.topics) {
        // Prefer LC slug so this question dedupes with NeetCode's copy.
        let slug = lcSlugFromUrl(topic.lc_link) ?? slugify(topic.question_title);
        if (seenSlugs.has(slug)) {
          slug = `${slug}-a2z-${topic.id}`;
        }
        seenSlugs.add(slug);

        const questionId = await upsertQuestion(db, {
          slug,
          title: topic.question_title,
          difficulty: striverDifficulty(topic.difficulty),
          tags: parseStriverTags(topic.ques_topic),
          leetcodeUrl: topic.lc_link,
          takeUForwardUrl: topic.plus_link ?? topic.editorial_link,
          articleUrl: topic.post_link,
          videoUrl: topic.yt_link,
        });

        await linkSheetQuestion(db, {
          sheetId,
          lessonId,
          questionId,
          order: topic.sl_no,
        });
        qCount++;
      }
    }
  }

  return { steps: stepCount, lessons: lessonCount, questions: qCount };
}

// ─────────────────────────────────────────────────────────────
// NeetCode 150 & Blind 75 — same upstream file, filtered on the boolean
// flag. NeetCode's site has no lesson-inside-step hierarchy, so each
// pattern becomes a Step and gets a single auto-generated Lesson.
// ─────────────────────────────────────────────────────────────

async function seedNeetCodeVariant(
  db: ReturnType<typeof drizzle<typeof schema>>,
  cfg: {
    slug: "neetcode-150" | "blind-75";
    name: string;
    description: string;
    filter: (r: NeetCodeRow) => boolean;
  },
): Promise<{ steps: number; lessons: number; questions: number }> {
  const all = readJson<NeetCodeRow[]>("neetcode-raw.json");
  const rows = all.filter(cfg.filter);

  const sheetId = await upsertSheet(db, {
    slug: cfg.slug,
    name: cfg.name,
    source: "https://neetcode.io/practice",
    description: cfg.description,
  });

  // Preserve upstream ordering: patterns appear in the order they first
  // occur in the JSON, which matches the neetcode.io page order.
  const patternOrder = new Map<string, number>();
  for (const r of rows) {
    if (!patternOrder.has(r.pattern)) patternOrder.set(r.pattern, patternOrder.size + 1);
  }

  let stepCount = 0;
  let lessonCount = 0;
  let qCount = 0;

  // Group questions per pattern, preserving their in-file order.
  const byPattern = new Map<string, NeetCodeRow[]>();
  for (const r of rows) {
    const bucket = byPattern.get(r.pattern) ?? [];
    bucket.push(r);
    byPattern.set(r.pattern, bucket);
  }

  for (const [pattern, list] of byPattern) {
    const stepId = await upsertStep(db, {
      sheetId,
      order: patternOrder.get(pattern)!,
      title: pattern,
    });
    stepCount++;

    const lessonId = await upsertLesson(db, {
      stepId,
      order: 1,
      title: pattern, // one lesson per step; keep the label meaningful
    });
    lessonCount++;

    let idx = 0;
    for (const r of list) {
      idx++;
      const slug = slugify(r.link.replace(/\/$/, "")) || slugify(r.problem);
      const leetcodeUrl = `https://leetcode.com/problems/${r.link.replace(/\/$/, "")}/`;
      const videoUrl = r.video ? `https://www.youtube.com/watch?v=${r.video}` : null;

      const questionId = await upsertQuestion(db, {
        slug,
        title: r.problem,
        difficulty: ncDifficulty(r.difficulty),
        tags: [pattern],
        leetcodeUrl,
        videoUrl,
      });

      await linkSheetQuestion(db, {
        sheetId,
        lessonId,
        questionId,
        order: idx,
      });
      qCount++;
    }
  }

  return { steps: stepCount, lessons: lessonCount, questions: qCount };
}

// ─────────────────────────────────────────────────────────────
// Companies — 12 seed rows. Logos via Clearbit; tier + focusAreas are
// reasonable defaults, easy to refine later.
// ─────────────────────────────────────────────────────────────

const COMPANY_SEED: Array<{
  slug: string;
  name: string;
  domain: string;
  tier: string;
  focusAreas: string[];
}> = [
  { slug: "amazon", name: "Amazon", domain: "amazon.com", tier: "tier-1", focusAreas: ["dsa", "system-design", "leadership-principles"] },
  { slug: "google", name: "Google", domain: "google.com", tier: "tier-1", focusAreas: ["dsa", "system-design", "algorithms"] },
  { slug: "meta", name: "Meta", domain: "meta.com", tier: "tier-1", focusAreas: ["dsa", "system-design", "product-sense"] },
  { slug: "microsoft", name: "Microsoft", domain: "microsoft.com", tier: "tier-1", focusAreas: ["dsa", "system-design"] },
  { slug: "apple", name: "Apple", domain: "apple.com", tier: "tier-1", focusAreas: ["dsa", "system-design", "domain-depth"] },
  { slug: "netflix", name: "Netflix", domain: "netflix.com", tier: "tier-1", focusAreas: ["system-design", "culture"] },
  { slug: "uber", name: "Uber", domain: "uber.com", tier: "tier-1", focusAreas: ["dsa", "system-design", "distributed-systems"] },
  { slug: "stripe", name: "Stripe", domain: "stripe.com", tier: "fintech", focusAreas: ["dsa", "api-design", "system-design"] },
  { slug: "airbnb", name: "Airbnb", domain: "airbnb.com", tier: "tier-1", focusAreas: ["dsa", "system-design", "product-sense"] },
  { slug: "coinbase", name: "Coinbase", domain: "coinbase.com", tier: "fintech", focusAreas: ["dsa", "system-design", "security"] },
  { slug: "databricks", name: "Databricks", domain: "databricks.com", tier: "tier-1", focusAreas: ["dsa", "system-design", "data-infra"] },
  { slug: "nvidia", name: "Nvidia", domain: "nvidia.com", tier: "tier-1", focusAreas: ["dsa", "system-design", "gpu-compute"] },
];

async function seedCompanies(
  db: ReturnType<typeof drizzle<typeof schema>>,
): Promise<number> {
  for (const c of COMPANY_SEED) {
    await db
      .insert(companies)
      .values({
        slug: c.slug,
        name: c.name,
        logoUrl: `https://logo.clearbit.com/${c.domain}`,
        tier: c.tier,
        focusAreas: c.focusAreas,
      })
      .onConflictDoUpdate({
        target: companies.slug,
        set: {
          name: c.name,
          logoUrl: `https://logo.clearbit.com/${c.domain}`,
          tier: c.tier,
          focusAreas: c.focusAreas,
        },
      });
  }
  return COMPANY_SEED.length;
}

// ─────────────────────────────────────────────────────────────
// Entrypoint
// ─────────────────────────────────────────────────────────────

async function main() {
  if (!process.env.DATABASE_URL) {
    throw new Error(
      "DATABASE_URL is not set. Add it to .env.local (see .env.example).",
    );
  }

  const client = postgres(process.env.DATABASE_URL, { prepare: false, max: 4 });
  const db = drizzle(client, { schema, casing: "snake_case" });

  console.log("→ Seeding NeetCode 150…");
  const nc150 = await seedNeetCodeVariant(db, {
    slug: "neetcode-150",
    name: "NeetCode 150",
    description:
      "150 hand-picked LeetCode problems across 18 patterns — the NeetCode roadmap.",
    filter: (r) => r.neetcode150 === true,
  });

  console.log("→ Seeding Blind 75…");
  const b75 = await seedNeetCodeVariant(db, {
    slug: "blind-75",
    name: "Blind 75",
    description:
      "The original 75-problem list circulated on Blind — the tightest core coverage.",
    filter: (r) => r.blind75 === true,
  });

  console.log("→ Seeding Striver A2Z…");
  const striver = await seedStriver(db);

  console.log("→ Seeding companies…");
  const companyCount = await seedCompanies(db);

  // Read-back the true totals so the summary reflects what's actually in
  // the DB (not just what this run inserted — matters on re-runs).
  const [{ count: sheetTotal }] = await db.execute<{ count: number }>(
    sql`SELECT COUNT(*)::int AS count FROM sheets`,
  );
  const [{ count: stepTotal }] = await db.execute<{ count: number }>(
    sql`SELECT COUNT(*)::int AS count FROM steps`,
  );
  const [{ count: lessonTotal }] = await db.execute<{ count: number }>(
    sql`SELECT COUNT(*)::int AS count FROM lessons`,
  );
  const [{ count: qTotal }] = await db.execute<{ count: number }>(
    sql`SELECT COUNT(*)::int AS count FROM questions`,
  );
  const [{ count: sqTotal }] = await db.execute<{ count: number }>(
    sql`SELECT COUNT(*)::int AS count FROM sheet_questions`,
  );
  const [{ count: companyTotal }] = await db.execute<{ count: number }>(
    sql`SELECT COUNT(*)::int AS count FROM companies`,
  );

  console.log("");
  console.log(
    `  This run — Striver: ${striver.questions}q / ${striver.steps}s / ${striver.lessons}l · ` +
      `NeetCode150: ${nc150.questions}q / ${nc150.steps}s · ` +
      `Blind75: ${b75.questions}q / ${b75.steps}s · ` +
      `Companies: ${companyCount}`,
  );
  console.log(
    `✓ Sheets: ${sheetTotal} · Steps: ${stepTotal} · Lessons: ${lessonTotal} · ` +
      `Questions: ${qTotal} · SheetQuestions: ${sqTotal} · Companies: ${companyTotal}`,
  );

  await client.end();
}

main().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
