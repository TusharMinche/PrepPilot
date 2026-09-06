/**
 * One-shot developer tool — refreshes the vendored JSONs under
 * `src/scripts/data/`. Run when the upstream sources materially change.
 *
 *   pnpm tsx src/scripts/scrape/fetch-sheets.ts
 *
 * Never called from the seed script or the app. Kept intentionally
 * unpolished; if it breaks, fix it or fetch by hand and drop the file in.
 */
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";

const OUT = resolve(process.cwd(), "src/scripts/data");

const SOURCES = [
  {
    file: "neetcode-raw.json",
    url: "https://raw.githubusercontent.com/neetcode-gh/leetcode/main/.problemSiteData.json",
  },
  {
    file: "striver-a2z-raw.json",
    // Wayback wrapper — the live TUF origin is often 522. `2025id_` picks
    // the latest snapshot without the wayback toolbar HTML.
    url: "https://web.archive.org/web/2025id_/https://backend.takeuforward.org/api/sheets/double/strivers_a2z_sheet",
  },
];

async function main() {
  for (const { file, url } of SOURCES) {
    process.stdout.write(`→ ${file}  `);
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${url} — HTTP ${res.status}`);
    const text = await res.text();
    // Validate JSON before writing so a bad response doesn't clobber a good file.
    JSON.parse(text);
    writeFileSync(resolve(OUT, file), text);
    console.log(`(${text.length.toLocaleString()} bytes)`);
  }
  console.log("Done. Remember to update `src/scripts/data/README.md` with a new date.");
}

main().catch((err) => {
  console.error("Fetch failed:", err);
  process.exit(1);
});
