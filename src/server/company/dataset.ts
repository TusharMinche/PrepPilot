/**
 * Company-wise LeetCode questions from the public
 * github.com/liquidslr/leetcode-company-wise-problems dataset: one folder
 * per company with CSVs for the last 30 days / 3 months / 6 months, each
 * row carrying difficulty, a relative frequency and topic tags.
 *
 * (The lists originate from LeetCode Premium's company tags — fine for a
 * personal practice tool, worth revisiting before charging money.)
 */
import type { CompanyDsaProblem, CompanyResearchData } from "@/db/schema";

const REPO = "liquidslr/leetcode-company-wise-problems";
const BRANCH = "main";
const WINDOWS = [
  { window: "30d", file: "1. Thirty Days.csv" },
  { window: "3m", file: "2. Three Months.csv" },
  { window: "6m", file: "3. Six Months.csv" },
] as const;
const MAX_PROBLEMS = 150;

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

let folderCache: { at: number; names: string[] } | null = null;

/** Top-level company folders (cached for a day; one GitHub API call). */
async function companyFolders(): Promise<string[]> {
  if (folderCache && Date.now() - folderCache.at < 24 * 3600_000) return folderCache.names;
  const res = await fetch(`https://api.github.com/repos/${REPO}/git/trees/${BRANCH}`, {
    headers: { Accept: "application/vnd.github+json", "User-Agent": "preppilot" },
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`GitHub tree ${res.status}`);
  const json = (await res.json()) as { tree: Array<{ path: string; type: string }> };
  const names = json.tree.filter((e) => e.type === "tree" && !e.path.startsWith(".")).map((e) => e.path);
  folderCache = { at: Date.now(), names };
  return names;
}

/** Find the dataset folder for a company name the user typed ("amazon", "J.P. Morgan"). */
export async function matchCompany(company: string): Promise<string | null> {
  const want = norm(company);
  if (!want) return null;
  const names = await companyFolders();
  return (
    names.find((n) => norm(n) === want) ??
    // "Amazon Web Services" → "Amazon", "Google India" → "Google"
    names.find((n) => norm(n).length >= 3 && want.startsWith(norm(n))) ??
    null
  );
}

/** Minimal CSV parser: handles quoted fields with commas and "" escapes. */
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += c;
  }
  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((f) => f.trim() !== ""));
}

async function loadWindow(folder: string, file: string, window: CompanyDsaProblem["window"]) {
  const url = `https://raw.githubusercontent.com/${REPO}/${BRANCH}/${encodeURIComponent(folder)}/${encodeURIComponent(file)}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(15_000) });
  if (!res.ok) return [];
  const [header, ...rows] = parseCsv(await res.text());
  if (!header) return [];
  const col = (name: string) => header.findIndex((h) => h.trim().toLowerCase() === name);
  const [iDiff, iTitle, iFreq, iLink, iTopics] = ["difficulty", "title", "frequency", "link", "topics"].map(col);
  return rows.flatMap((r): CompanyDsaProblem[] => {
    const difficulty = r[iDiff!]?.trim().toLowerCase();
    const link = r[iLink!]?.trim() ?? "";
    const slug = link.match(/problems\/([^/?#]+)/)?.[1];
    if (!slug || (difficulty !== "easy" && difficulty !== "medium" && difficulty !== "hard")) return [];
    return [
      {
        title: r[iTitle!]?.trim() ?? slug,
        slug,
        difficulty,
        frequency: Number(r[iFreq!]) || 0,
        topics: (r[iTopics!] ?? "").split(",").map((t) => t.trim()).filter(Boolean),
        window,
      },
    ];
  });
}

/** DSA picture for a company, or null if it isn't in the dataset. */
export async function companyDsa(company: string): Promise<CompanyResearchData["dsa"]> {
  const folder = await matchCompany(company);
  if (!folder) return null;

  const lists = await Promise.all(WINDOWS.map((w) => loadWindow(folder, w.file, w.window)));
  const sixMonths = lists[2]!.length ? lists[2]! : lists.flat();
  if (!sixMonths.length) return null;

  // Topic share over the last 6 months, weighted by how often each problem comes up.
  const weight = new Map<string, number>();
  let total = 0;
  for (const p of sixMonths) {
    const w = Math.max(p.frequency, 1);
    for (const t of p.topics) {
      weight.set(t, (weight.get(t) ?? 0) + w);
      total += w;
    }
  }
  const topTopics = [...weight.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 12)
    .map(([topic, w]) => ({ topic, share: Math.round((w / total) * 1000) / 1000 }));

  // Most recent window first; each problem listed once, at its most recent window.
  const seen = new Set<string>();
  const problems: CompanyDsaProblem[] = [];
  for (const list of lists) {
    for (const p of [...list].sort((a, b) => b.frequency - a.frequency)) {
      if (seen.has(p.slug)) continue;
      seen.add(p.slug);
      problems.push(p);
    }
  }

  return { datasetCompany: folder, topTopics, problems: problems.slice(0, MAX_PROBLEMS) };
}
