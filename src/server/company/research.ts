/**
 * Company research: what does <company> ask a <role> with <experience>?
 *
 *   1. DSA — the LeetCode company-wise dataset (structured, real frequencies).
 *   2. Everything else — Gemini with Google Search grounding reads recent
 *      interview-experience posts and writes a cited report; a second call
 *      turns that report into JSON. Questions without a source are dropped.
 *
 * Results are cached per normalised company|role|experience and shared by
 * every user, refreshed after RESEARCH_TTL_MS. Status lives on the row:
 * null → "pending" → "ready" | "failed".
 */
import { z } from "zod";
import { and, eq, isNull, lt, or, sql } from "drizzle-orm";
import { GoogleGenAI } from "@google/genai";
import { db } from "@/db";
import { companyResearch, type CompanyResearchData } from "@/db/schema";
import { env } from "@/env";
import { ROUND_KINDS } from "@/lib/rounds";
import { AiError, completeJson, withModelFallback } from "../ai";
import { companyDsa } from "./dataset";

export const RESEARCH_TTL_MS = 30 * 24 * 3600_000;
/** A pending job older than this is assumed dead and may be retried. */
export const RESEARCH_STALE_MS = 5 * 60_000;

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");
export const researchKey = (company: string, role: string, experience: string) =>
  [company, role, experience].map(norm).join("|");

/** Find or create the research row, and claim it for a (re)run if needed. */
export async function ensureResearch(input: { company: string; role: string; experience: string }) {
  const key = researchKey(input.company, input.role, input.experience);
  await db.insert(companyResearch).values({ key, ...input }).onConflictDoNothing({ target: companyResearch.key });
  const row = await db.query.companyResearch.findFirst({ where: eq(companyResearch.key, key) });
  if (!row) throw new Error("company research row missing");
  return { id: row.id, claimed: await claimResearch(row.id) };
}

/** Mark as pending unless it's fresh or already running. True → caller should run it. */
export async function claimResearch(id: string, force = false): Promise<boolean> {
  const now = Date.now();
  const res = await db
    .update(companyResearch)
    .set({ status: "pending", requestedAt: new Date(), error: null })
    .where(
      and(
        eq(companyResearch.id, id),
        or(
          isNull(companyResearch.status),
          eq(companyResearch.status, "failed"),
          and(eq(companyResearch.status, "pending"), lt(companyResearch.requestedAt, new Date(now - RESEARCH_STALE_MS))),
          and(
            eq(companyResearch.status, "ready"),
            force
              ? sql`true`
              : lt(companyResearch.researchedAt, new Date(now - RESEARCH_TTL_MS)),
          ),
        ),
      ),
    )
    .returning({ id: companyResearch.id });
  return res.length > 0;
}

export async function runResearch(id: string): Promise<void> {
  const row = await db.query.companyResearch.findFirst({ where: eq(companyResearch.id, id) });
  if (!row) return;
  const started = Date.now();

  const [dsa, web] = await Promise.allSettled([
    companyDsa(row.company),
    webResearch(row.company, row.role, row.experience),
  ]);

  if (web.status === "rejected") {
    console.error("[research] web", row.key, web.reason);
    await db
      .update(companyResearch)
      .set({ status: "failed", error: errorMessage(web.reason) })
      .where(eq(companyResearch.id, id));
    return;
  }
  if (dsa.status === "rejected") console.error("[research] dataset", row.key, dsa.reason);

  const data: CompanyResearchData = {
    ...web.value,
    // GitHub hiccup → keep the previous DSA data rather than wiping it.
    dsa: dsa.status === "fulfilled" ? dsa.value : (row.data?.dsa ?? null),
  };
  await db
    .update(companyResearch)
    .set({ status: "ready", data, error: null, researchedAt: new Date() })
    .where(eq(companyResearch.id, id));
  console.log(`[research] ${row.key} ready in ${Math.round((Date.now() - started) / 1000)}s`);
}

function errorMessage(err: unknown): string {
  const status = (err as { status?: unknown }).status;
  if (status === 429) return "The AI service's free quota is used up for now. Try again later.";
  if (status === 503) return "The AI service is busy. Try again in a minute.";
  return "Research failed. Try again.";
}

// ── Web research ────────────────────────────────────────────────

// `refs` are the [n] citation numbers that follow the question in the report.
const sourced = z.object({ question: z.string().min(1).max(400), refs: z.array(z.number().int()).max(6) });

const structuredSchema = z.object({
  overview: z.string().min(1).max(1000),
  rounds: z
    .array(
      z.object({
        kind: z.enum(ROUND_KINDS),
        name: z.string().min(1).max(80),
        description: z.string().max(400),
        focus: z.array(z.string().max(80)).max(8),
      }),
    )
    .min(1)
    .max(10),
  fundamentals: z.array(z.string().min(1).max(80)).max(15),
  technicalQuestions: z.array(sourced.extend({ topic: z.string().max(80) })).max(15),
  lldQuestions: z.array(sourced).max(10),
  hldQuestions: z.array(sourced).max(8),
  behavioral: z.object({
    framework: z.string().max(120).nullable(),
    themes: z.array(z.string().max(120)).max(12),
    questions: z.array(sourced).max(12),
  }),
});

type WebResearch = Omit<CompanyResearchData, "dsa">;

async function webResearch(company: string, role: string, experience: string): Promise<WebResearch> {
  const { report, sources: cited } = await withModelFallback([env.RESEARCH_MODEL, env.MOCK_MODEL, env.LITE_MODEL], (model) =>
    groundedReport(model, company, role, experience),
  );

  const { data } = await withModelFallback([env.LITE_MODEL, env.MOCK_MODEL, env.FEEDBACK_MODEL], (model) =>
    completeJson({
      model,
      schema: structuredSchema,
      maxTokens: 8192,
      timeoutMs: 90_000,
      messages: [
        {
          role: "system",
          content: `Convert an interview research report into JSON. Use ONLY what the report says; never add questions of your own.

{
  "overview": "2-4 sentences: how the process runs for this level",
  "rounds": [ the interview rounds in order, each mapped to a kind:
    "dsa" (coding / data structures & algorithms, incl. online assessment coding),
    "lld" (low-level / object-oriented / machine-coding design),
    "hld" (high-level / system design),
    "technical" (projects, resume deep-dive, CS fundamentals, tech theory),
    "behavioral" (behavioural, hiring manager, bar raiser, culture, leadership principles)
    { "kind", "name": "the company's own name for the round", "description": "1-2 sentences", "focus": ["short topic", ...] } ],
  "fundamentals": ["CS / role topics they ask, short names"],
  "technicalQuestions": [ { "question", "topic", "refs": [citation numbers] } ],
  "lldQuestions": [ { "question", "refs": [...] } ],
  "hldQuestions": [ { "question", "refs": [...] } ],
  "behavioral": { "framework": "e.g. Amazon Leadership Principles, or null", "themes": [...], "questions": [ { "question", "refs": [...] } ] }
}

Rules:
- The report marks its sources with citation numbers like [3] or [2][5] after a sentence or list item. For each question, "refs" is the numbers on that question's line (or, if the line has none, on the sentence that introduces that list). Use [] if there are none.
- Use empty arrays where the report says "none reported".
- Clean questions into one clear sentence each.`,
        },
        { role: "user", content: report },
      ],
    }),
  );

  // Attach the first real citation; drop questions nothing backs up.
  const keep = <T extends { refs: number[] }>(qs: T[]) =>
    qs.flatMap(({ refs, ...q }) => {
      const src = refs.map((n) => cited[n - 1]).find((c) => c?.url);
      return src ? [{ ...q, source: src.title || hostOf(src.url), url: src.url }] : [];
    });
  const seen = new Set<string>();
  return {
    overview: data.overview,
    rounds: data.rounds,
    fundamentals: data.fundamentals,
    technicalQuestions: keep(data.technicalQuestions),
    lldQuestions: keep(data.lldQuestions),
    hldQuestions: keep(data.hldQuestions),
    behavioral: { ...data.behavioral, questions: keep(data.behavioral.questions) },
    sources: cited.filter((s) => s.url && (seen.has(s.url) ? false : (seen.add(s.url), true))),
  };
}

function hostOf(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "web";
  }
}

async function groundedReport(model: string, company: string, role: string, experience: string) {
  if (!env.AI_API_KEY) throw new AiError("AI_API_KEY is not set.");
  // Search grounding is only on v1beta.
  const ai = new GoogleGenAI({ apiKey: env.AI_API_KEY, httpOptions: { apiVersion: "v1beta" } });
  const year = new Date().getFullYear();

  const res = await ai.models.generateContent({
    model,
    contents: `Research how ${company} interviews candidates for "${role}" (experience: ${experience}). Prefer interview experiences posted in ${year - 1}-${year} on LeetCode Discuss, GeeksforGeeks, Glassdoor, Reddit, Medium and similar sites.

Write a factual report with these sections:
1. PROCESS: the rounds in order (name, what is tested, length if known), for this level.
2. FUNDAMENTALS: CS and role topics asked in technical rounds (e.g. OOP, DBMS, OS, networking, language internals).
3. TECHNICAL QUESTIONS: up to 12 theory or project questions candidates reported being asked.
4. LOW-LEVEL DESIGN: up to 8 LLD / machine-coding problems reported, or "none reported" if this level doesn't get an LLD round.
5. SYSTEM DESIGN: up to 6 high-level design problems reported, or "none reported".
6. BEHAVIOURAL: the framework they assess (if any) and up to 10 behavioural questions reported.

Only include questions you actually found. After each question write its source site in brackets, like (leetcode.com). Do not invent questions. Do not list DSA coding problems.`,
    config: { tools: [{ googleSearch: {} }], temperature: 0.2 },
  });

  const text = res.text?.trim();
  if (!text) throw new AiError("Empty research report", 503);

  const meta = res.candidates?.[0]?.groundingMetadata;
  const chunks = (meta?.groundingChunks ?? []).slice(0, 30);
  const report = withCitations(res.text ?? "", meta?.groundingSupports ?? [], chunks.length);
  // Index i here is citation [i + 1] in the report.
  const sources = await Promise.all(
    chunks.map((c) => resolveSource({ title: c.web?.title ?? "", url: c.web?.uri ?? "" })),
  );
  return { report, sources };
}

/**
 * Insert [n] markers after each grounded segment (Gemini gives UTF-8 byte
 * offsets), so the JSON step can tell which source backs which question.
 */
function withCitations(
  text: string,
  supports: Array<{ segment?: { endIndex?: number }; groundingChunkIndices?: number[] }>,
  chunkCount: number,
): string {
  const bytes = Buffer.from(text, "utf8");
  const marks = supports
    .map((s) => ({
      end: s.segment?.endIndex ?? -1,
      refs: (s.groundingChunkIndices ?? []).filter((i) => i < chunkCount),
    }))
    .filter((m) => m.end >= 0 && m.end <= bytes.length && m.refs.length)
    .sort((a, b) => a.end - b.end);
  let out = "";
  let at = 0;
  for (const m of marks) {
    out += bytes.subarray(at, m.end).toString("utf8") + m.refs.map((i) => `[${i + 1}]`).join("");
    at = m.end;
  }
  return out + bytes.subarray(at).toString("utf8");
}

/**
 * Grounding returns Google redirect links that expire; follow each once to
 * store the real article URL.
 */
async function resolveSource(s: { title: string; url: string }) {
  if (!s.url) return s;
  try {
    const res = await fetch(s.url, { redirect: "manual", signal: AbortSignal.timeout(5000) });
    const loc = res.headers.get("location");
    return loc && /^https?:\/\//.test(loc) ? { ...s, url: loc } : s;
  } catch {
    return s;
  }
}
