/**
 * LeetCode's public GraphQL API: a user's solved-topic counts, problem
 * lists filtered by difficulty/topic, and full problem statements.
 *
 * Statements are cached in `leetcode_problems`; topic counts on the user row.
 */
import sanitizeHtml from "sanitize-html";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import {
  leetcodeProblems,
  users,
  type CodeLanguage,
  type DsaProblem,
  type LeetcodeTopics,
} from "@/db/schema";

const ENDPOINT = "https://leetcode.com/graphql";
const TOPICS_TTL_MS = 24 * 3600_000;
const PROBLEM_TTL_MS = 30 * 24 * 3600_000;

export class LeetcodeError extends Error {}

async function gql<T>(query: string, variables: Record<string, unknown>): Promise<T> {
  const res = await fetch(ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json", Referer: "https://leetcode.com" },
    body: JSON.stringify({ query, variables }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new LeetcodeError(`LeetCode returned ${res.status}`);
  const json = (await res.json()) as { data?: T; errors?: Array<{ message: string }> };
  if (!json.data) throw new LeetcodeError(json.errors?.[0]?.message ?? "LeetCode request failed");
  return json.data;
}

// ── User topics ─────────────────────────────────────────────────

type TagCount = { tagName: string; tagSlug: string; problemsSolved: number };

/** Solved counts per topic for a LeetCode username, cached on the user row for a day. */
export async function userTopics(userId: string, username: string): Promise<LeetcodeTopics> {
  const user = await db.query.users.findFirst({ where: eq(users.id, userId) });
  const cached = user?.leetcodeTopics;
  if (
    cached &&
    cached.username.toLowerCase() === username.toLowerCase() &&
    Date.now() - new Date(cached.fetchedAt).getTime() < TOPICS_TTL_MS
  ) {
    return cached;
  }

  const data = await gql<{
    matchedUser: {
      tagProblemCounts: { advanced: TagCount[]; intermediate: TagCount[]; fundamental: TagCount[] };
    } | null;
  }>(
    `query($u: String!) { matchedUser(username: $u) { tagProblemCounts {
      advanced { tagName tagSlug problemsSolved }
      intermediate { tagName tagSlug problemsSolved }
      fundamental { tagName tagSlug problemsSolved } } } }`,
    { u: username },
  );
  if (!data.matchedUser) throw new LeetcodeError(`LeetCode user "${username}" not found.`);

  const c = data.matchedUser.tagProblemCounts;
  const topics: LeetcodeTopics = {
    username,
    fetchedAt: new Date().toISOString(),
    tags: [...c.fundamental, ...c.intermediate, ...c.advanced]
      .filter((t) => t.problemsSolved > 0)
      .map((t) => ({ slug: t.tagSlug, name: t.tagName, solved: t.problemsSolved }))
      .sort((a, b) => b.solved - a.solved),
  };
  await db.update(users).set({ leetcodeTopics: topics }).where(eq(users.id, userId));
  return topics;
}

// ── Problem statements ──────────────────────────────────────────

const LANG_MAP: Record<string, CodeLanguage> = {
  python3: "python3",
  java: "java",
  cpp: "cpp",
  javascript: "javascript",
};

/** The full problem, or null when it's premium-only (no statement available). */
export async function getProblem(slug: string): Promise<DsaProblem | null> {
  const row = await db.query.leetcodeProblems.findFirst({ where: eq(leetcodeProblems.slug, slug) });
  if (row && Date.now() - row.fetchedAt.getTime() < PROBLEM_TTL_MS) return row.paidOnly ? null : row.data;

  const { question: q } = await gql<{
    question: {
      title: string;
      difficulty: string;
      isPaidOnly: boolean;
      content: string | null;
      hints: string[];
      topicTags: Array<{ name: string; slug: string }>;
      codeSnippets: Array<{ langSlug: string; code: string }> | null;
    } | null;
  }>(
    `query($s: String!) { question(titleSlug: $s) {
      title difficulty isPaidOnly content hints topicTags { name slug } codeSnippets { langSlug code } } }`,
    { s: slug },
  );
  if (!q) throw new LeetcodeError(`Problem "${slug}" not found.`);

  const paid = q.isPaidOnly || !q.content;
  const problem: DsaProblem | null = paid
    ? null
    : {
        slug,
        title: q.title,
        difficulty: q.difficulty.toLowerCase() as DsaProblem["difficulty"],
        topics: q.topicTags,
        html: cleanHtml(q.content!),
        text: htmlToText(q.content!),
        hints: q.hints.map(htmlToText).slice(0, 4),
        snippets: Object.fromEntries(
          (q.codeSnippets ?? []).flatMap((s) => (LANG_MAP[s.langSlug] ? [[LANG_MAP[s.langSlug], s.code]] : [])),
        ),
      };

  await db
    .insert(leetcodeProblems)
    .values({ slug, paidOnly: paid ? 1 : 0, data: problem, fetchedAt: new Date() })
    .onConflictDoUpdate({
      target: leetcodeProblems.slug,
      set: { paidOnly: paid ? 1 : 0, data: problem, fetchedAt: new Date() },
    });
  return problem;
}

function cleanHtml(html: string): string {
  return sanitizeHtml(html, {
    allowedTags: ["p", "br", "strong", "b", "em", "i", "u", "code", "pre", "ul", "ol", "li", "sup", "sub", "img", "span", "div", "font"],
    allowedAttributes: { img: ["src", "alt", "width", "height"] },
    allowedSchemes: ["https"],
  });
}

function htmlToText(html: string): string {
  const text = sanitizeHtml(
    html
      .replace(/<sup>/g, "^")
      .replace(/<\/(p|div|pre|li)>/g, "\n")
      .replace(/<br\s*\/?>/g, "\n")
      .replace(/<li>/g, "- "),
    { allowedTags: [], allowedAttributes: {} },
  );
  return text
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

// ── Problem lists ───────────────────────────────────────────────

type ListItem = { titleSlug: string; isPaidOnly: boolean; topicTags: Array<{ slug: string }> };

async function listProblems(difficulty: string, tag: string | null, skip: number, limit: number) {
  const data = await gql<{ questionList: { totalNum: number; data: ListItem[] } }>(
    `query($f: QuestionListFilterInput, $skip: Int, $limit: Int) {
      questionList(categorySlug: "", limit: $limit, skip: $skip, filters: $f) {
        totalNum data { titleSlug isPaidOnly topicTags { slug } } } }`,
    { f: { difficulty: difficulty.toUpperCase(), ...(tag ? { tags: [tag] } : {}) }, skip, limit },
  );
  return data.questionList;
}

const shuffle = <T>(a: T[]) => {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
};

/**
 * Practice mode: a random free problem at this difficulty. With known
 * topics, every tag on the problem must be one the candidate has solved
 * (so "hard" means hard within what they know, not a topic they've never seen).
 */
export async function pickPracticeProblem(opts: {
  difficulty: DsaProblem["difficulty"];
  known: LeetcodeTopics | null;
  exclude: Set<string>;
}): Promise<DsaProblem> {
  const knownSlugs = new Set(opts.known?.tags.map((t) => t.slug));
  const fits = (p: ListItem) =>
    !p.isPaidOnly &&
    !opts.exclude.has(p.titleSlug) &&
    (!opts.known || p.topicTags.every((t) => knownSlugs.has(t.slug)));

  // Try topics weighted by how much they've practised them.
  const tags = opts.known
    ? shuffle(opts.known.tags.flatMap((t) => Array(Math.min(t.solved, 20)).fill(t.slug) as string[])).filter(
        (s, i, a) => a.indexOf(s) === i,
      )
    : [null];

  for (const tag of tags.slice(0, 6)) {
    const { totalNum } = await listProblems(opts.difficulty, tag, 0, 1);
    if (!totalNum) continue;
    const skip = Math.max(0, Math.floor(Math.random() * Math.max(1, totalNum - 50)));
    const { data } = await listProblems(opts.difficulty, tag, skip, 50);
    for (const item of shuffle(data.filter(fits))) {
      const p = await getProblem(item.titleSlug);
      if (p) return p;
    }
  }
  throw new LeetcodeError("Couldn't find a problem that matches your topics. Try another difficulty.");
}

/**
 * Company round: one of the company's recently asked problems, favouring
 * the most frequent, preferring ones inside the candidate's known topics.
 */
export async function pickCompanyProblem(opts: {
  problems: Array<{ slug: string; topics: string[]; frequency: number; difficulty: string }>;
  known: LeetcodeTopics | null;
  exclude: Set<string>;
}): Promise<DsaProblem> {
  const knownNames = new Set(opts.known?.tags.map((t) => t.name.toLowerCase()));
  const pool = opts.problems.filter((p) => !opts.exclude.has(p.slug)).slice(0, 40);
  const inTopics = opts.known ? pool.filter((p) => p.topics.every((t) => knownNames.has(t.toLowerCase()))) : [];
  const candidates = inTopics.length >= 3 ? inTopics : pool;
  if (!candidates.length) throw new LeetcodeError("No recent problems for this company.");

  // Weighted random by frequency (so the top problems come up more often),
  // tilted towards mediums like a real round.
  const tilt: Record<string, number> = { easy: 0.4, medium: 1.5, hard: 0.8 };
  const w = (p: (typeof candidates)[number]) => Math.max(p.frequency, 1) * (tilt[p.difficulty] ?? 1);
  const order: typeof candidates = [];
  const left = [...candidates];
  while (left.length) {
    const total = left.reduce((s, p) => s + w(p), 0);
    let r = Math.random() * total;
    const i = left.findIndex((p) => (r -= w(p)) <= 0);
    order.push(...left.splice(i < 0 ? 0 : i, 1));
  }
  for (const c of order.slice(0, 8)) {
    const p = await getProblem(c.slug);
    if (p) return p;
  }
  throw new LeetcodeError("Couldn't load a problem for this company right now. Try again.");
}
