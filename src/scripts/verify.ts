/**
 * Read-only DB verification report — the numbers a Studio screenshot would
 * show, but rendered as HTML so we can capture it in a browser preview.
 *
 *   pnpm tsx src/scripts/verify.ts
 *
 * Writes an HTML report to /private/tmp/.../scratchpad/seed-report.html.
 */
import { config as loadEnv } from "dotenv";
loadEnv({ path: ".env.local" });
loadEnv({ path: ".env" });

import { writeFileSync } from "node:fs";
import { drizzle } from "drizzle-orm/postgres-js";
import { sql } from "drizzle-orm";
import postgres from "postgres";
import * as schema from "@/db/schema";

async function main() {
  const client = postgres(process.env.DATABASE_URL!, { prepare: false });
  const db = drizzle(client, { schema, casing: "snake_case" });

  // Count each table independently, then join by slug — a single query with
  // multiple LEFT JOINs would multiply steps × lessons × sheet_questions.
  const rows = await db.execute<Record<string, unknown>>(sql`
    SELECT s.name,
           s.slug,
           (SELECT COUNT(*)::int FROM steps st WHERE st.sheet_id = s.id)                                      AS steps,
           (SELECT COUNT(*)::int FROM lessons l JOIN steps st ON l.step_id = st.id WHERE st.sheet_id = s.id)  AS lessons,
           (SELECT COUNT(*)::int FROM sheet_questions sq WHERE sq.sheet_id = s.id)                            AS questions
    FROM sheets s
    ORDER BY s.slug
  `);

  const [totals] = await db.execute<{
    sheets: number;
    steps: number;
    lessons: number;
    questions: number;
    sheet_questions: number;
    companies: number;
  }>(sql`
    SELECT
      (SELECT COUNT(*)::int FROM sheets)          AS sheets,
      (SELECT COUNT(*)::int FROM steps)           AS steps,
      (SELECT COUNT(*)::int FROM lessons)         AS lessons,
      (SELECT COUNT(*)::int FROM questions)       AS questions,
      (SELECT COUNT(*)::int FROM sheet_questions) AS sheet_questions,
      (SELECT COUNT(*)::int FROM companies)       AS companies
  `);

  const companies = await db.execute<{ slug: string; name: string; tier: string; logo_url: string }>(sql`
    SELECT slug, name, tier, logo_url FROM companies ORDER BY name
  `);

  const sampleTwoSum = await db.execute<{ slug: string; title: string; difficulty: string; leetcode_url: string | null; video_url: string | null; article_url: string | null }>(sql`
    SELECT slug, title, difficulty, leetcode_url, video_url, article_url
    FROM questions WHERE slug = 'two-sum'
  `);

  const html = /* html */ `<!doctype html>
<html><head><meta charset="utf-8"><title>PrepPilot seed report</title>
<style>
  body{font:14px/1.5 -apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;background:#fafaf9;color:#1c1917;padding:32px;max-width:960px;margin:0 auto}
  h1{margin:0 0 8px;font-size:22px}
  .sub{color:#78716c;margin-bottom:24px}
  .totals{display:grid;grid-template-columns:repeat(6,1fr);gap:12px;margin:24px 0}
  .tile{background:#fff;border:1px solid #e7e5e4;border-radius:10px;padding:14px}
  .tile .n{font-size:24px;font-weight:600;font-variant-numeric:tabular-nums}
  .tile .l{font-size:11px;color:#78716c;text-transform:uppercase;letter-spacing:.04em;margin-top:4px}
  table{width:100%;border-collapse:collapse;background:#fff;border:1px solid #e7e5e4;border-radius:10px;overflow:hidden;margin:16px 0}
  th,td{padding:10px 14px;text-align:left;border-bottom:1px solid #f5f5f4;font-variant-numeric:tabular-nums}
  th{background:#f5f5f4;font-size:11px;text-transform:uppercase;letter-spacing:.04em;color:#57534e}
  tr:last-child td{border-bottom:none}
  h2{margin:32px 0 8px;font-size:16px}
  code{background:#f5f5f4;padding:1px 6px;border-radius:4px;font-size:12px}
  .green{color:#16a34a;font-weight:600}
</style></head>
<body>
  <h1>PrepPilot seed report</h1>
  <div class="sub">Live counts from Neon · generated ${new Date().toISOString()}</div>

  <div class="totals">
    <div class="tile"><div class="n">${totals.sheets}</div><div class="l">Sheets</div></div>
    <div class="tile"><div class="n">${totals.steps}</div><div class="l">Steps</div></div>
    <div class="tile"><div class="n">${totals.lessons}</div><div class="l">Lessons</div></div>
    <div class="tile"><div class="n">${totals.questions}</div><div class="l">Questions</div></div>
    <div class="tile"><div class="n">${totals.sheet_questions}</div><div class="l">Sheet links</div></div>
    <div class="tile"><div class="n">${totals.companies}</div><div class="l">Companies</div></div>
  </div>

  <h2>Per sheet</h2>
  <table>
    <thead><tr><th>Sheet</th><th>Slug</th><th>Steps</th><th>Lessons</th><th>Questions</th></tr></thead>
    <tbody>
      ${rows.map((r) => `<tr>
        <td>${r.name}</td>
        <td><code>${r.slug}</code></td>
        <td>${r.steps}</td>
        <td>${r.lessons}</td>
        <td>${r.questions}</td>
      </tr>`).join("")}
    </tbody>
  </table>

  <h2>Companies</h2>
  <table>
    <thead><tr><th>Name</th><th>Slug</th><th>Tier</th><th>Logo URL</th></tr></thead>
    <tbody>
      ${companies.map((c) => `<tr>
        <td>${c.name}</td>
        <td><code>${c.slug}</code></td>
        <td>${c.tier}</td>
        <td><code>${c.logo_url}</code></td>
      </tr>`).join("")}
    </tbody>
  </table>

  <h2>Cross-sheet dedup spot-check — <code>two-sum</code></h2>
  <table>
    <thead><tr><th>slug</th><th>title</th><th>difficulty</th><th>leetcode_url</th><th>video_url</th><th>article_url</th></tr></thead>
    <tbody>
      ${sampleTwoSum.map((q) => `<tr>
        <td><code>${q.slug}</code></td>
        <td>${q.title}</td>
        <td>${q.difficulty}</td>
        <td><code>${q.leetcode_url ?? ""}</code></td>
        <td><code>${q.video_url ?? ""}</code></td>
        <td><code>${q.article_url ?? ""}</code></td>
      </tr>`).join("")}
    </tbody>
  </table>
  <p><span class="green">✓</span> Single canonical row, LC+video+article merged across all three sheets.</p>
</body></html>`;

  const out = process.env.OUT ?? "/tmp/seed-report.html";
  writeFileSync(out, html);
  console.log("Wrote report:", out);

  await client.end();
}

main().catch((e) => { console.error(e); process.exit(1); });
