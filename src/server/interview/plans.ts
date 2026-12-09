/**
 * Which interviews have a live room, and how to build their plan and the
 * interviewer's instructions — one place for every live round type.
 */
import { TRPCError } from "@trpc/server";
import { eq } from "drizzle-orm";
import type { Db } from "@/db";
import { companyPreps, type InterviewConfig, type InterviewPlan, type interviews } from "@/db/schema";
import { env } from "@/env";
import { ROUND_META, isCodingRound } from "@/lib/rounds";
import { buildCompanyPlan, companyInstructions } from "./company";
import { dsaInstructions, dsaPlan } from "./dsa";
import { lldInstructions, lldPlan } from "./lld";
import { buildResumePlan, resumeInstructions } from "./resume";

type Row = typeof interviews.$inferSelect;

export function isLive(config: InterviewConfig): boolean {
  if (config.type === "resume" || config.type === "dsa") return true;
  return ROUND_META[config.round].live;
}

export function minutesFor(config: InterviewConfig): number {
  return isCodingRound(config) ? env.DSA_MINUTES : env.INTERVIEW_MINUTES;
}

function problemOf(row: Row) {
  if (!row.problem) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "This round has no problem yet." });
  return row.problem;
}

async function loadPrep(db: Db, prepId: string) {
  const prep = await db.query.companyPreps.findFirst({
    where: eq(companyPreps.id, prepId),
    with: { research: true },
  });
  if (!prep) throw new TRPCError({ code: "NOT_FOUND", message: "Company prep not found." });
  const research = prep.research.data;
  if (!research) {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Company research isn't ready yet." });
  }
  return { prep, research };
}

export async function buildPlan(db: Db, row: Row): Promise<InterviewPlan> {
  const c = row.config;
  if (isCodingRound(c)) {
    const p = problemOf(row);
    return p.kind === "lld" ? lldPlan(p) : dsaPlan(p);
  }
  if (c.type === "resume") return buildResumePlan(c.resumeText, c.role);
  if (c.type === "company") {
    const { prep, research } = await loadPrep(db, c.prepId);
    return buildCompanyPlan({
      round: c.round,
      company: prep.company,
      role: prep.role,
      experience: prep.experience,
      research,
      resumeText: prep.resumeText,
    });
  }
  throw new TRPCError({ code: "BAD_REQUEST", message: "This round has no live room yet." });
}

/**
 * A plan built without any model call, from what the row already has: the
 * resume text, or the company's researched questions. Start uses it when the
 * lobby's tailored plan (buildPlan, a text-model call) isn't ready, so a busy
 * or retired text model can never stop the voice call from starting.
 */
export async function quickPlan(db: Db, row: Row): Promise<InterviewPlan> {
  const c = row.config;
  if (isCodingRound(c)) {
    const p = problemOf(row);
    return p.kind === "lld" ? lldPlan(p) : dsaPlan(p);
  }

  const resumeBlock = (text: string | null) =>
    text ? `\nTheir resume (pick questions from it):\n"""\n${text.slice(0, 5000)}\n"""` : "";

  if (c.type === "resume") {
    return {
      candidateSummary: `Interviewing for ${c.role}.${resumeBlock(c.resumeText)}`,
      topics: [
        { title: "Most recent work", why: "Start from what they do now", questions: ["Walk me through your current role and what you own."] },
        { title: "Project deep-dive", why: "Their strongest project on the resume", questions: ["Pick the project on your resume you're proudest of: how does it work, and why did you build it that way?", "What broke, and how did you fix it?"] },
        { title: "Fundamentals", why: "The technologies they list", questions: ["Explain one technology from your resume in your own words, with a practical example."] },
        { title: "Trade-offs", why: "Judgement", questions: ["Tell me about a design decision you'd make differently today, and why."] },
      ],
    };
  }

  if (c.type !== "company") throw new TRPCError({ code: "BAD_REQUEST", message: "This round has no live room yet." });
  const { prep, research } = await loadPrep(db, c.prepId);
  if (c.round === "behavioral") {
    const qs = research.behavioral.questions.map((q) => q.question);
    const topics = [];
    for (let i = 0; i < Math.min(qs.length, 10); i += 2) {
      topics.push({
        title: research.behavioral.themes[i / 2] ?? `Situation ${i / 2 + 1}`,
        why: research.behavioral.framework ?? "Reported by candidates",
        questions: qs.slice(i, i + 2),
      });
    }
    return {
      candidateSummary: `Interviewing for ${prep.role} at ${prep.company} (${prep.experience}).${resumeBlock(prep.resumeText)}`,
      topics: topics.length
        ? topics
        : [{ title: "Past situations", why: "Behavioural round", questions: ["Tell me about a time you disagreed with a teammate and how it ended."] }],
    };
  }

  // Technical: a project first, then the fundamentals candidates reported.
  const byTopic = new Map<string, string[]>();
  for (const q of research.technicalQuestions) {
    const list = byTopic.get(q.topic) ?? [];
    if (list.length < 2) list.push(q.question);
    byTopic.set(q.topic, list);
  }
  return {
    candidateSummary: `Interviewing for ${prep.role} at ${prep.company} (${prep.experience}).${resumeBlock(prep.resumeText)}`,
    topics: [
      { title: "A project", why: "Design choices and trade-offs", questions: ["Walk me through a project you're proud of: how it works and why you built it that way."] },
      ...[...byTopic.entries()].slice(0, 3).map(([title, questions]) => ({ title, why: "Reported by candidates", questions })),
      { title: "Scenario", why: "Practical judgement", questions: [`A service you own for ${prep.role.toLowerCase()} work gets slow under load. How do you find out why?`] },
    ],
  };
}

export async function buildInstructions(
  db: Db,
  row: Row,
  plan: InterviewPlan,
  minutes: number,
  candidateName: string | null,
): Promise<string> {
  const c = row.config;
  if (isCodingRound(c)) {
    return (problemOf(row).kind === "lld" ? lldInstructions : dsaInstructions)({
      problem: problemOf(row),
      minutes,
      candidateName,
      company: c.type === "company" ? c.company : null,
      role: c.type === "company" ? c.role : "Software Engineer",
    });
  }
  if (c.type === "resume") return resumeInstructions({ plan, role: c.role, minutes, candidateName });
  if (c.type === "company") {
    const { prep, research } = await loadPrep(db, c.prepId);
    return companyInstructions({
      plan,
      round: c.round,
      company: prep.company,
      role: prep.role,
      minutes,
      candidateName,
      framework: research.behavioral.framework,
    });
  }
  throw new TRPCError({ code: "BAD_REQUEST", message: "This round has no live room yet." });
}
