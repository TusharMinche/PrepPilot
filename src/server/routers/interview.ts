/**
 * Interviews — created from the Practice form, summarised on the Dashboard.
 *
 * The live interview room isn't built yet, so `create` only records the
 * setup (status "scheduled"). Score / feedback / duration get filled in
 * once the room exists.
 */
import { z } from "zod";
import { and, avg, count, desc, eq, gte } from "drizzle-orm";
import { interviews, users, type InterviewConfig } from "@/db/schema";
import { createTRPCRouter, protectedProcedure } from "../trpc";

/** Cap on stored resume text — plenty for a 1–2 page resume. */
export const MAX_RESUME_CHARS = 20_000;

const createInput = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("company"),
    company: z.string().trim().min(1, "Enter a company").max(80),
    role: z.string().trim().min(1, "Enter a role").max(80),
    experience: z.string().trim().min(1).max(40),
  }),
  z.object({
    type: z.literal("resume"),
    role: z.string().trim().min(1, "Enter a role").max(80),
    resumeFileName: z.string().trim().min(1).max(200),
    resumeText: z.string().trim().min(50, "Resume text looks empty").max(MAX_RESUME_CHARS),
  }),
  z.object({
    type: z.literal("dsa"),
    difficulty: z.enum(["easy", "medium", "hard"]),
    leetcodeUsername: z
      .string()
      .trim()
      .max(40)
      .regex(/^[A-Za-z0-9_-]*$/, "Letters, numbers, - and _ only")
      .optional(),
  }),
]);

export const interviewRouter = createTRPCRouter({
  /** Prefill data for the Practice form. */
  me: protectedProcedure.query(({ ctx }) => ({
    leetcodeUsername: ctx.user.leetcodeUsername,
  })),

  create: protectedProcedure.input(createInput).mutation(async ({ ctx, input }) => {
    let config: InterviewConfig;
    if (input.type === "dsa") {
      const username = input.leetcodeUsername || null;
      config = { type: "dsa", difficulty: input.difficulty, leetcodeUsername: username };
      // Remember the LeetCode username so the form is prefilled next time.
      if (username !== ctx.user.leetcodeUsername) {
        await ctx.db
          .update(users)
          .set({ leetcodeUsername: username, updatedAt: new Date() })
          .where(eq(users.id, ctx.user.id));
      }
    } else {
      config = input;
    }

    const [row] = await ctx.db
      .insert(interviews)
      .values({ userId: ctx.user.id, type: input.type, config })
      .returning({ id: interviews.id });
    return { id: row!.id };
  }),

  /** Numbers for the Dashboard stat row. */
  stats: protectedProcedure.query(async ({ ctx }) => {
    const mine = eq(interviews.userId, ctx.user.id);
    const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

    const [byType, [completed], [thisWeek]] = await Promise.all([
      ctx.db
        .select({ type: interviews.type, n: count() })
        .from(interviews)
        .where(mine)
        .groupBy(interviews.type),
      ctx.db
        .select({ n: count(), avgScore: avg(interviews.score) })
        .from(interviews)
        .where(and(mine, eq(interviews.status, "completed"))),
      ctx.db
        .select({ n: count() })
        .from(interviews)
        .where(and(mine, gte(interviews.createdAt, weekAgo))),
    ]);

    const typeCounts = { company: 0, resume: 0, dsa: 0 };
    for (const r of byType) typeCounts[r.type] = r.n;

    return {
      total: typeCounts.company + typeCounts.resume + typeCounts.dsa,
      completed: completed?.n ?? 0,
      avgScore: completed?.avgScore == null ? null : Math.round(Number(completed.avgScore)),
      thisWeek: thisWeek?.n ?? 0,
      byType: typeCounts,
    };
  }),

  /** Most recent interviews for the Dashboard list. */
  recent: protectedProcedure.query(({ ctx }) =>
    ctx.db
      .select({
        id: interviews.id,
        type: interviews.type,
        status: interviews.status,
        config: interviews.config,
        score: interviews.score,
        createdAt: interviews.createdAt,
      })
      .from(interviews)
      .where(eq(interviews.userId, ctx.user.id))
      .orderBy(desc(interviews.createdAt))
      .limit(10),
  ),
});
