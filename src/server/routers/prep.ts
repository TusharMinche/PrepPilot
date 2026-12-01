/**
 * Company preps — "I'm preparing for Amazon, SDE, 0–2 years". Saved once,
 * then the candidate comes back to the company page to take or retake any
 * round without filling the form again.
 */
import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { after } from "next/server";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import type { Db } from "@/db";
import { companyPreps, companyResearch, interviews } from "@/db/schema";
import { ROUND_KINDS, ROUND_META, type RoundKind } from "@/lib/rounds";
import { companyRounds, computeReadiness } from "@/lib/readiness";
import { createTRPCRouter, protectedProcedure } from "../trpc";
import { claimResearch, ensureResearch, runResearch } from "../company/research";
import { MAX_RESUME_CHARS } from "./interview";
import { seenProblemSlugs } from "../interview/dsa";
import { pickLldProblem } from "../interview/lld";
import { LeetcodeError, pickCompanyProblem, pickPracticeProblem, userTopics } from "../dsa/leetcode";

async function loadOwned(db: Db, userId: string, id: string) {
  const prep = await db.query.companyPreps.findFirst({
    where: and(eq(companyPreps.id, id), eq(companyPreps.userId, userId)),
    with: { research: true },
  });
  if (!prep) throw new TRPCError({ code: "NOT_FOUND", message: "Company not found." });
  return prep;
}

/** Per-round progress for a set of preps, from their interviews. */
async function roundProgress(db: Db, userId: string, prepIds: string[]) {
  if (!prepIds.length) return new Map<string, RoundSummary[]>();
  const rows = await db
    .select({
      id: interviews.id,
      prepId: interviews.prepId,
      config: interviews.config,
      status: interviews.status,
      score: interviews.score,
      feedbackStatus: interviews.feedbackStatus,
      // Only the criteria, for readiness; not the whole report.
      criteria: sql<Array<{ name: string; score: number }> | null>`${interviews.feedback}->'criteria'`,
      createdAt: interviews.createdAt,
    })
    .from(interviews)
    .where(and(eq(interviews.userId, userId), inArray(interviews.prepId, prepIds)))
    .orderBy(desc(interviews.createdAt));

  const out = new Map<string, RoundSummary[]>();
  for (const r of rows) {
    if (r.config.type !== "company" || !r.prepId) continue;
    const list = out.get(r.prepId) ?? [];
    list.push({
      id: r.id,
      round: r.config.round,
      status: r.status,
      score: r.score,
      feedbackStatus: r.feedbackStatus,
      criteria: r.criteria,
      createdAt: r.createdAt,
    });
    out.set(r.prepId, list);
  }
  return out;
}

type RoundSummary = {
  id: string;
  round: RoundKind;
  status: "scheduled" | "in_progress" | "completed" | "cancelled";
  score: number | null;
  feedbackStatus: string | null;
  criteria: Array<{ name: string; score: number }> | null;
  createdAt: Date;
};

function queueResearch(id: string) {
  after(() => runResearch(id));
}

export const prepRouter = createTRPCRouter({
  /** The user's saved companies, most recently used first. */
  list: protectedProcedure.query(async ({ ctx }) => {
    const preps = await ctx.db
      .select({
        id: companyPreps.id,
        company: companyPreps.company,
        role: companyPreps.role,
        experience: companyPreps.experience,
        updatedAt: companyPreps.updatedAt,
        researchStatus: companyResearch.status,
        // Just what readiness needs from the research, not the whole blob.
        researchKinds: sql<RoundKind[] | null>`(select jsonb_agg(r->>'kind') from jsonb_array_elements(${companyResearch.data}->'rounds') r)`,
        hasDsa: sql<boolean>`coalesce(jsonb_typeof(${companyResearch.data}->'dsa') = 'object', false)`,
      })
      .from(companyPreps)
      .innerJoin(companyResearch, eq(companyResearch.id, companyPreps.researchId))
      .where(eq(companyPreps.userId, ctx.user.id))
      .orderBy(desc(companyPreps.updatedAt));
    const progress = await roundProgress(ctx.db, ctx.user.id, preps.map((p) => p.id));
    return preps.map(({ researchKinds, hasDsa, ...p }) => {
      const attempts = progress.get(p.id) ?? [];
      return {
        ...p,
        interviews: attempts,
        readiness: researchKinds ? computeReadiness(companyRounds(researchKinds, hasDsa), attempts) : null,
      };
    });
  }),

  /**
   * Save (or reopen) a company prep and start researching it. The same
   * company + role + experience reopens the existing prep; a new resume
   * replaces the old one.
   */
  create: protectedProcedure
    .input(
      z.object({
        company: z.string().trim().min(1, "Enter a company").max(80),
        role: z.string().trim().min(1, "Enter a role").max(80),
        experience: z.string().trim().min(1).max(40),
        resume: z
          .object({
            fileName: z.string().trim().min(1).max(200),
            text: z.string().trim().min(50, "Resume text looks empty").max(MAX_RESUME_CHARS),
          })
          .optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const research = await ensureResearch(input);
      if (research.claimed) queueResearch(research.id);

      const resume = input.resume
        ? { resumeFileName: input.resume.fileName, resumeText: input.resume.text }
        : {};
      const [row] = await ctx.db
        .insert(companyPreps)
        .values({
          userId: ctx.user.id,
          researchId: research.id,
          company: input.company,
          role: input.role,
          experience: input.experience,
          ...resume,
        })
        .onConflictDoUpdate({
          target: [companyPreps.userId, companyPreps.researchId],
          set: { updatedAt: new Date(), ...resume },
        })
        .returning({ id: companyPreps.id });
      return { id: row!.id };
    }),

  /** The company page: research + every round taken so far. */
  get: protectedProcedure
    .input(z.object({ id: z.string().uuid() }))
    .query(async ({ ctx, input }) => {
      const prep = await loadOwned(ctx.db, ctx.user.id, input.id);
      const progress = await roundProgress(ctx.db, ctx.user.id, [prep.id]);
      return {
        id: prep.id,
        company: prep.company,
        role: prep.role,
        experience: prep.experience,
        resumeFileName: prep.resumeFileName,
        research: {
          status: prep.research.status,
          error: prep.research.error,
          researchedAt: prep.research.researchedAt,
          data: prep.research.data,
        },
        interviews: progress.get(prep.id) ?? [],
        readiness: prep.research.data
          ? computeReadiness(
              companyRounds(prep.research.data.rounds.map((r) => r.kind), !!prep.research.data.dsa),
              progress.get(prep.id) ?? [],
            )
          : null,
      };
    }),

  /** Re-run research (after a failure, or to refresh old results). */
  refresh: protectedProcedure
    .input(z.object({ id: z.string().uuid() }))
    .mutation(async ({ ctx, input }) => {
      const prep = await loadOwned(ctx.db, ctx.user.id, input.id);
      const r = prep.research;
      // Fresh results are shared by everyone; only allow a forced refresh once a day.
      const force = !r.researchedAt || Date.now() - r.researchedAt.getTime() > 24 * 3600_000;
      const claimed = await claimResearch(r.id, force);
      if (claimed) queueResearch(r.id);
      return { started: claimed };
    }),

  /** Open a round: continues an unfinished one, otherwise starts a new attempt. */
  startRound: protectedProcedure
    .input(z.object({ id: z.string().uuid(), round: z.enum(ROUND_KINDS) }))
    .mutation(async ({ ctx, input }) => {
      if (!ROUND_META[input.round].live) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "This round is coming soon." });
      }
      const prep = await loadOwned(ctx.db, ctx.user.id, input.id);
      if (!prep.research.data) {
        throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Still researching this company." });
      }

      const progress = (await roundProgress(ctx.db, ctx.user.id, [prep.id])).get(prep.id) ?? [];
      const open = progress.find(
        (r) => r.round === input.round && (r.status === "scheduled" || r.status === "in_progress"),
      );
      await ctx.db.update(companyPreps).set({ updatedAt: new Date() }).where(eq(companyPreps.id, prep.id));
      if (open) return { id: open.id };

      // DSA: one of the company's recent problems, inside the candidate's
      // LeetCode topics when we know them.
      let problem = null;
      if (input.round === "lld") {
        try {
          problem = await pickLldProblem({
            reported: prep.research.data.lldQuestions,
            exclude: await seenProblemSlugs(ctx.db, ctx.user.id),
            company: prep.company,
            experience: prep.experience,
          });
        } catch (err) {
          console.error("[prep.startRound] lld", err);
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "Couldn't prepare the design problem (the AI service is busy). Try again.",
          });
        }
      }
      if (input.round === "dsa") {
        try {
          const known = ctx.user.leetcodeUsername
            ? await userTopics(ctx.user.id, ctx.user.leetcodeUsername).catch(() => null)
            : null;
          const exclude = await seenProblemSlugs(ctx.db, ctx.user.id);
          const dsa = prep.research.data.dsa;
          problem = dsa
            ? await pickCompanyProblem({ problems: dsa.problems, known, exclude })
            : await pickPracticeProblem({ difficulty: "medium", known, exclude });
        } catch (err) {
          if (err instanceof LeetcodeError) throw new TRPCError({ code: "BAD_REQUEST", message: err.message });
          console.error("[prep.startRound] problem", err);
          throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Couldn't reach LeetCode. Try again." });
        }
      }

      const [row] = await ctx.db
        .insert(interviews)
        .values({
          userId: ctx.user.id,
          type: "company",
          prepId: prep.id,
          problem,
          config: {
            type: "company",
            prepId: prep.id,
            round: input.round,
            company: prep.company,
            role: prep.role,
            experience: prep.experience,
          },
        })
        .returning({ id: interviews.id });
      return { id: row!.id };
    }),
});
