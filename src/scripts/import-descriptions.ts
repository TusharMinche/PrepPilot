/**
 * Offline problem-statement ingestion.
 *
 *   pnpm db:import-descriptions                    # everything, skip populated
 *   pnpm db:import-descriptions --force            # re-fetch and overwrite
 *   pnpm db:import-descriptions --only s1,s2       # just these slugs
 *
 * Populates `questions.description` from three sources, all idempotent:
 *   1. hand-authored HTML in data/descriptions.json  (`html` shape)
 *   2. arbitrary article URLs in the same file        (`sourceUrl` shape)
 *   3. LeetCode's public GraphQL, for every question with a leetcodeUrl
 *
 * Every external HTTP call lives HERE, never in a tRPC procedure — the runtime
 * only ever reads the stored column. Matches seed.ts's env-load + own client.
 */
import { config as loadEnv } from "dotenv";
// .env.local first (Next.js dev), then .env — before anything reads DATABASE_URL.
loadEnv({ path: ".env.local" });
loadEnv({ path: ".env" });

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { drizzle } from "drizzle-orm/postgres-js";
import { and, eq, isNotNull, inArray, sql } from "drizzle-orm";
import postgres from "postgres";
import * as cheerio from "cheerio";
import * as schema from "@/db/schema";
import { questions } from "@/db/schema";
import { sanitizeDescription } from "./sanitize";

// ─────────────────────────────────────────────────────────────
// Input file shape
// ─────────────────────────────────────────────────────────────

type DescriptionEntry = { html: string } | { sourceUrl: string };
type DescriptionsFile = Record<string, DescriptionEntry>;

// ─────────────────────────────────────────────────────────────
// Small utilities
// ─────────────────────────────────────────────────────────────

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** LeetCode URL → trailing slug (mirrors seed.ts). */
function lcSlugFromUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  const m = url.match(/leetcode\.com\/problems\/([a-z0-9-]+)/i);
  return m ? m[1].toLowerCase() : null;
}

/** A browser-ish UA — some sources 403 the default fetch agent. */
const UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36";

/**
 * Pull the main readable content out of an arbitrary article page. Tries the
 * most specific containers first, falling back to <body>. Returns "" if the
 * page has nothing usable.
 */
function extractMainContent(rawHtml: string): string {
  const $ = cheerio.load(rawHtml);
  // Strip obvious chrome before picking a container.
  $("script, style, noscript, nav, header, footer, aside, form").remove();
  const selectors = [
    "#problem-body",
    "#article-content",
    "article",
    "main",
    "body",
  ];
  for (const sel of selectors) {
    const el = $(sel).first();
    if (el.length) {
      const html = el.html();
      if (html && html.trim().length > 0) return html;
    }
  }
  return "";
}

// ─────────────────────────────────────────────────────────────
// Args
// ─────────────────────────────────────────────────────────────

function parseArgs(argv: string[]) {
  const force = argv.includes("--force");
  let only: Set<string> | null = null;
  const onlyIdx = argv.indexOf("--only");
  if (onlyIdx !== -1 && argv[onlyIdx + 1]) {
    only = new Set(
      argv[onlyIdx + 1]
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
    );
  }
  return { force, only };
}

// ─────────────────────────────────────────────────────────────
// Main
// ─────────────────────────────────────────────────────────────

async function main() {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL is not set. Add it to .env.local.");
  }
  const { force, only } = parseArgs(process.argv.slice(2));
  const wanted = (slug: string) => !only || only.has(slug);

  const file = resolve("src/scripts/data/descriptions.json");
  const entries = JSON.parse(readFileSync(file, "utf8")) as DescriptionsFile;

  const client = postgres(process.env.DATABASE_URL, { prepare: false, max: 4 });
  const db = drizzle(client, { schema, casing: "snake_case" });

  const stats = { html: 0, url: 0, leetcode: 0, skipped: 0, failed: 0 };

  /**
   * Write a sanitized description to a slug, honoring idempotency. Returns
   * "saved" | "skipped" | "missing" (slug not in DB).
   */
  async function save(slug: string, rawHtml: string) {
    const rows = await db
      .select({ id: questions.id, hasDesc: sql<boolean>`${questions.description} IS NOT NULL` })
      .from(questions)
      .where(eq(questions.slug, slug))
      .limit(1);
    if (rows.length === 0) return "missing" as const;
    if (rows[0].hasDesc && !force) return "skipped" as const;

    const clean = sanitizeDescription(rawHtml);
    if (!clean) return "missing" as const; // nothing usable after sanitize
    await db
      .update(questions)
      .set({ description: clean })
      .where(eq(questions.id, rows[0].id));
    return "saved" as const;
  }

  // ── Phases 1 & 2: descriptions.json (html + sourceUrl) ────────
  for (const [slug, entry] of Object.entries(entries)) {
    if (!wanted(slug)) continue;

    if ("html" in entry) {
      const res = await save(slug, entry.html);
      if (res === "saved") stats.html++;
      else if (res === "skipped") stats.skipped++;
      else {
        stats.failed++;
        console.warn(`  ⚠ no question found for slug "${slug}" (hand-authored)`);
      }
      continue;
    }

    // sourceUrl shape → fetch + scrape.
    try {
      const resp = await fetch(entry.sourceUrl, { headers: { "User-Agent": UA } });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const content = extractMainContent(await resp.text());
      if (!content) throw new Error("no extractable content");
      const res = await save(slug, content);
      if (res === "saved") {
        stats.url++;
        console.log(`  ✓ ${slug} ← ${entry.sourceUrl}`);
      } else if (res === "skipped") stats.skipped++;
      else {
        stats.failed++;
        console.warn(`  ⚠ no question found for slug "${slug}" (sourceUrl)`);
      }
    } catch (err) {
      stats.failed++;
      const msg = err instanceof Error ? err.message : "unknown";
      console.warn(`  ⚠ fetch failed for "${slug}" (${entry.sourceUrl}): ${msg}`);
    }
    await sleep(500); // courtesy gap between external fetches
  }

  // ── Phase 3: LeetCode GraphQL for every leetcodeUrl question ──
  const lcCandidates = await db
    .select({
      id: questions.id,
      slug: questions.slug,
      leetcodeUrl: questions.leetcodeUrl,
      hasDesc: sql<boolean>`${questions.description} IS NOT NULL`,
    })
    .from(questions)
    .where(
      only
        ? and(isNotNull(questions.leetcodeUrl), inArray(questions.slug, [...only]))
        : isNotNull(questions.leetcodeUrl),
    );

  const LC_QUERY =
    "query q($slug: String!) { question(titleSlug: $slug) { content title difficulty } }";

  // Print a heartbeat every N slugs so a 4-minute LC sweep doesn't look hung.
  const pending = lcCandidates.filter((r) => !r.hasDesc || force).length;
  const skipping = lcCandidates.length - pending;
  console.log(
    `→ LeetCode: ${pending} to fetch, ${skipping} already have descriptions (skipping)`,
  );
  const startedAt = Date.now();
  let processed = 0;

  for (const row of lcCandidates) {
    if (row.hasDesc && !force) {
      stats.skipped++;
      continue;
    }
    const lcSlug = lcSlugFromUrl(row.leetcodeUrl);
    if (!lcSlug) {
      stats.failed++;
      continue;
    }
    try {
      const resp = await fetch("https://leetcode.com/graphql", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "User-Agent": UA,
          Referer: `https://leetcode.com/problems/${lcSlug}/`,
        },
        body: JSON.stringify({ query: LC_QUERY, variables: { slug: lcSlug } }),
      });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const json = (await resp.json()) as {
        data?: { question?: { content?: string | null } | null };
      };
      const content = json.data?.question?.content;
      if (!content) throw new Error("no content (locked/premium?)");
      const clean = sanitizeDescription(content);
      if (!clean) throw new Error("empty after sanitize");
      await db
        .update(questions)
        .set({ description: clean })
        .where(eq(questions.id, row.id));
      stats.leetcode++;
    } catch (err) {
      stats.failed++;
      const msg = err instanceof Error ? err.message : "unknown";
      console.warn(`  ⚠ LeetCode "${lcSlug}" failed: ${msg}`);
    }
    processed++;
    // Heartbeat every 25 slugs with an ETA so silent stretches don't look hung.
    if (processed % 25 === 0 || processed === pending) {
      const elapsed = (Date.now() - startedAt) / 1000;
      const rate = processed / Math.max(elapsed, 0.001);
      const eta = Math.max(0, (pending - processed) / rate);
      console.log(
        `  … ${processed}/${pending} fetched · ${elapsed.toFixed(0)}s elapsed · ~${eta.toFixed(0)}s left`,
      );
    }
    await sleep(500); // ≤ 1 request / 500ms so we don't hammer LC
  }

  await client.end();

  console.log(
    `\n✓ Imported ${stats.html} hand-authored, ${stats.url} from URL, ` +
      `${stats.leetcode} from LeetCode. Skipped ${stats.skipped} already-populated. ` +
      `Failed ${stats.failed}.`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
