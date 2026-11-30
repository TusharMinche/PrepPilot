/**
 * Which interviews have a live room, and how to build their plan and the
 * interviewer's instructions — one place for every live round type.
 */
import { TRPCError } from "@trpc/server";
import { eq } from "drizzle-orm";
import type { Db } from "@/db";
import { companyPreps, type InterviewConfig, type InterviewPlan, type interviews } from "@/db/schema";
import { ROUND_META } from "@/lib/rounds";
import { buildCompanyPlan, companyInstructions } from "./company";
import { buildResumePlan, resumeInstructions } from "./resume";

type Row = typeof interviews.$inferSelect;

export function isLive(config: InterviewConfig): boolean {
  if (config.type === "resume") return true;
  if (config.type === "company") return ROUND_META[config.round].live;
  return false;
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

export async function buildInstructions(
  db: Db,
  row: Row,
  plan: InterviewPlan,
  minutes: number,
  candidateName: string | null,
): Promise<string> {
  const c = row.config;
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
