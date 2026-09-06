# Vendored seed data

These JSONs are the raw upstream responses, cached to disk so `pnpm db:seed`
never hits the network. Small, deterministic, safe to commit.

Re-fetch when the upstream is materially updated (new problems added, links
changed) — a lightweight scraper lives in `../scrape/`.

## `striver-a2z-raw.json`

- **Source:** `https://backend.takeuforward.org/api/sheets/double/strivers_a2z_sheet`
- **Fetched via:** `https://web.archive.org/web/2025id_/…` (the live TUF origin
  was 522 at fetch time; Wayback returns the latest good snapshot)
- **Fetched on:** 2026-09-06
- **Shape:** array of 18 `step` objects → `sub_steps[]` → `topics[]` (455
  leaf questions)
- **Difficulty scale:** integer 0/1/2 (0≈easy/basics, 1≈medium, 2≈hard)

## `neetcode-raw.json`

- **Source:** `https://raw.githubusercontent.com/neetcode-gh/leetcode/main/.problemSiteData.json`
- **Fetched on:** 2026-09-06
- **License:** GPL-3.0 (see upstream repo)
- **Shape:** flat array of 450 problems. `neetcode150: true` marks the 150
  set; `blind75: true` marks the 75 set. `pattern` is the category label.
- **URLs:** LeetCode = `https://leetcode.com/problems/<link>`; YouTube =
  `https://www.youtube.com/watch?v=<video>`.
