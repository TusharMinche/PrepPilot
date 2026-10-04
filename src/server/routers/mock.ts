/**
 * Mock interview procedures. Named `mock` on the root router.
 *
 * Non-streaming ops live here; the live chat (interviewer turns + hints)
 * streams over SSE from `app/api/mock/stream/route.ts`.
 *
 * Read paths:
 *   lobbyData        — everything the /mock lobby needs in one query
 *   companyPreview   — top seeded questions for (company, role)
 *   getSession       — live-room payload (problem, transcript, timers)
 *   history          — grid rows for /mock/history
 *   getMock          — a finished mock + feedback for the report page
 *
 * Write paths:
 *   start            — pick question, cancel any in-progress mock, AI opener
 *   runCode          — Piston run that never touches practice progress
 *   saveCode         — debounced editor snapshot (survives reload)
 *   end              — complete + generate feedback synchronously
 *   generateFeedback — retry feedback if the AI call failed during `end`
 *   applyWeakTopics  — flag weak-topic questions for revision (idempotent)
 */
import { z } from "zod";
import { and, eq, inArray, sql } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { createTRPCRouter, protectedProcedure } from "../trpc";
import { companies, mockInterviews, questions } from "@/db/schema";
import { env } from "@/env";
import type { Db } from "@/db";
import { AiError, aiModelName, completeJson, isAiConfigured } from "../ai";
import { run as runPiston } from "../piston";
import { MAX_CODE_CHARS, MAX_STDIN_CHARS, takeRunToken } from "./dsa";
import {
  pickCompanyQuestion,
  pickProgressQuestion,
  questionTopic,
  textArray,
  type PickResult,
} from "../mock/pick-question";
import {
  interviewerSystemPrompt,
  htmlToText,
  openerInstruction,
  openerSchema,
} from "../mock/prompts";
import {
  MAX_TURNS,
  candidateTurns,
  flagWeakTopicsForRevision,
  generateFeedback,
  loadOwnedSession,
  saveCodeSnapshot,
} from "../mock/session";
import { TOPIC_LABELS, labelsFor } from "../mock/topics";

const sessionIdInput = z.object({ sessionId: z.string().uuid() });
const roleSchema = z.enum(["sde1", "sde2", "senior"]);

/** Map provider failures to a TRPC error the UI can toast verbatim. */
function aiFailure(err: unknown): never {
  if (err instanceof TRPCError) throw err;
  if (err instanceof AiError) {
    throw new TRPCError({
      code: err.status === 429 ? "TOO_MANY_REQUESTS" : "INTERNAL_SERVER_ERROR",
      message: err.message,
    });
  }
  throw err;
}

/** History/grid row shape, shared by lobbyData.recent and history. */
async function historyRows(db: Db, userId: string, limit: number) {
  const rows = await db.execute<{
    id: string;
    status: "scheduled" | "in_progress" | "completed" | "cancelled";
    mode: "company" | "progress";
    role: string | null;
    topic: string | null;
    company_name: string | null;
    company_logo: string | null;
    question_title: string | null;
    overall_score: number | null;
    verdict: string | null;
    started_at: Date | null;
    ended_at: Date | null;
    duration_min: number | null;
    created_at: Date;
  }>(sql`
    SELECT m.id, m.status, m.mode, m.role, m.topic,
      c.name AS company_name, c.logo_url AS company_logo,
      q.title AS question_title,
      m.overall_score, m.feedback->>'verdict' AS verdict,
      m.started_at, m.ended_at, m.duration_min, m.created_at
    FROM mock_interviews m
    LEFT JOIN companies c ON c.id = m.company_id
    LEFT JOIN questions q ON q.id = m.question_id
    WHERE m.user_id = ${userId}
      AND m.status IN ('completed', 'in_progress')
    ORDER BY m.created_at DESC
    LIMIT ${limit}
  `);
  return [...rows].map((r) => ({
    ...r,
    // Raw sql`` returns timestamps as strings on some drivers; normalize.
    started_at: r.started_at ? new Date(r.started_at) : null,
    ended_at: r.ended_at ? new Date(r.ended_at) : null,
    created_at: new Date(r.created_at),
  }));
}

export type MockHistoryRow = Awaited<ReturnType<typeof historyRows>>[number];

export const mockRouter = createTRPCRouter({
  lobbyData: protectedProcedure.query(async ({ ctx }) => {
    const companyRows = await ctx.db.execute<{
      id: string;
      slug: string;
      name: string;
      logo_url: string | null;
      pool_count: number;
    }>(sql`
      SELECT c.id, c.slug, c.name, c.logo_url,
        (SELECT COUNT(*)::int FROM company_questions cq WHERE cq.company_id = c.id) AS pool_count
      FROM companies c
      ORDER BY c.name
    `);

    const allLabels = labelsFor(Object.keys(TOPIC_LABELS));
    const [progress] = await ctx.db.execute<{
      studied: number;
      labels: string[] | null;
      last_active: string | null;
    }>(sql`
      SELECT
        COUNT(*)::int AS studied,
        (
          SELECT array_agg(DISTINCT t) FROM user_question_progress uqp2
          JOIN questions q2 ON q2.id = uqp2.question_id,
          LATERAL unnest(q2.tags) AS t
          WHERE uqp2.user_id = ${ctx.user.id}
            AND (uqp2.solved = TRUE OR uqp2.revise = TRUE)
            AND uqp2.last_touched_at > NOW() - INTERVAL '30 days'
            AND t = ANY(${textArray(allLabels)})
        ) AS labels,
        MAX(uqp.last_touched_at)::text AS last_active
      FROM user_question_progress uqp
      WHERE uqp.user_id = ${ctx.user.id}
        AND (uqp.solved = TRUE OR uqp.revise = TRUE)
    `);
    // Count canonical topics, not raw labels ("Trees" + "Binary Tree" = 1).
    const topicSet = new Set<string>();
    for (const l of progress?.labels ?? []) {
      for (const [slug, ls] of Object.entries(TOPIC_LABELS)) {
        if ((ls as readonly string[]).includes(l)) topicSet.add(slug);
      }
    }

    const [usage] = await ctx.db.execute<{ used: number }>(sql`
      SELECT COUNT(*)::int AS used FROM mock_interviews
      WHERE user_id = ${ctx.user.id} AND created_at > NOW() - INTERVAL '24 hours'
    `);

    const recent = await historyRows(ctx.db, ctx.user.id, 6);
    const inProgress = recent.find((r) => r.status === "in_progress") ?? null;

    return {
      aiConfigured: isAiConfigured(),
      model: aiModelName(),
      companies: [...companyRows],
      progress: {
        hasProgressData: Number(progress?.studied ?? 0) > 0,
        topicsInRotation: topicSet.size,
        lastActive: progress?.last_active ?? null,
      },
      usage: { used: Number(usage?.used ?? 0), max: env.MOCK_MAX_PER_DAY },
      inProgress,
      recent: recent.filter((r) => r.status === "completed"),
    };
  }),

  companyPreview: protectedProcedure
    .input(z.object({ companyId: z.string().uuid(), role: roleSchema }))
    .query(async ({ ctx, input }) => {
      const rows = await ctx.db.execute<{
        id: string;
        title: string;
        difficulty: "easy" | "medium" | "hard";
        frequency: number;
      }>(sql`
        SELECT q.id, q.title, q.difficulty, cq.frequency
        FROM company_questions cq
        JOIN questions q ON q.id = cq.question_id
        WHERE cq.company_id = ${input.companyId}
          AND (cq.role = ${input.role} OR cq.role IS NULL)
        ORDER BY cq.frequency DESC, cq.asked_year DESC NULLS LAST
        LIMIT 5
      `);
      return [...rows];
    }),

  start: protectedProcedure
    .input(
      z.discriminatedUnion("mode", [
        z.object({
          mode: z.literal("company"),
          companyId: z.string().uuid(),
          role: roleSchema,
          durationMin: z.union([z.literal(15), z.literal(30), z.literal(45)]),
          questionId: z.string().uuid().optional(),
        }),
        z.object({
          mode: z.literal("progress"),
          role: roleSchema.optional(),
          durationMin: z.union([z.literal(15), z.literal(30), z.literal(45)]),
          questionId: z.string().uuid().optional(),
        }),
      ]),
    )
    .mutation(async ({ ctx, input }) => {
      if (!isAiConfigured()) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: "Mock interviews need an AI API key — add AI_API_KEY to .env.local.",
        });
      }

      const [usage] = await ctx.db.execute<{ used: number }>(sql`
        SELECT COUNT(*)::int AS used FROM mock_interviews
        WHERE user_id = ${ctx.user.id} AND created_at > NOW() - INTERVAL '24 hours'
      `);
      if (Number(usage?.used ?? 0) >= env.MOCK_MAX_PER_DAY) {
        throw new TRPCError({
          code: "TOO_MANY_REQUESTS",
          message: `You've hit today's limit of ${env.MOCK_MAX_PER_DAY} mocks. Try again tomorrow.`,
        });
      }

      // ── Pick the question ──
      let company: { id: string; slug: string; name: string } | null = null;
      if (input.mode === "company") {
        const [c] = await ctx.db
          .select({ id: companies.id, slug: companies.slug, name: companies.name })
          .from(companies)
          .where(eq(companies.id, input.companyId))
          .limit(1);
        if (!c) throw new TRPCError({ code: "NOT_FOUND", message: "Unknown company." });
        company = c;
      }

      let pick: PickResult | null;
      if (input.questionId) {
        pick = {
          questionId: input.questionId,
          reason: "retry",
          topic: await questionTopic(ctx.db, input.questionId),
        };
      } else if (input.mode === "company") {
        pick = await pickCompanyQuestion(ctx.db, ctx.user.id, company!, input.role);
      } else {
        pick = await pickProgressQuestion(ctx.db, ctx.user.id);
      }
      if (!pick) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message:
            input.mode === "progress"
              ? "Solve a few questions first, then come back — progress mocks build on what you've studied."
              : "Couldn't find a suitable question. Enroll in a sheet first.",
        });
      }

      const [q] = await ctx.db
        .select({
          id: questions.id,
          title: questions.title,
          difficulty: questions.difficulty,
          tags: questions.tags,
          description: questions.description,
        })
        .from(questions)
        .where(eq(questions.id, pick.questionId))
        .limit(1);
      if (!q)
        throw new TRPCError({ code: "NOT_FOUND", message: "Question not found." });

      const role = input.role ?? ctx.user.targetRole ?? "sde2";
      const hasStored = !!q.description?.trim();

      // ── Opener (+ problem statement when none is stored) ──
      // Done before any writes so an AI failure doesn't burn a daily slot.
      let opener;
      try {
        opener = await completeJson({
          messages: [
            {
              role: "system",
              content: interviewerSystemPrompt({
                candidateName: ctx.user.name?.split(" ")[0] ?? null,
                companyName: company?.name ?? null,
                role,
                title: q.title,
                difficulty: q.difficulty,
                tags: q.tags ?? [],
                problemText: hasStored ? htmlToText(q.description!) : null,
                durationMin: input.durationMin,
              }),
            },
            { role: "user", content: "[The candidate has joined the interview.]" },
            { role: "user", content: openerInstruction(q.title, hasStored) },
          ],
          schema: openerSchema,
          maxTokens: 4096,
        });
      } catch (err) {
        aiFailure(err);
      }

      const problemStatement =
        !hasStored && opener.data.problem
          ? {
              statement: opener.data.problem.statement,
              examples: opener.data.problem.examples.map((e) => ({
                input: e.input,
                output: e.output,
                ...(e.explanation ? { explanation: e.explanation } : {}),
              })),
              constraints: opener.data.problem.constraints,
            }
          : null;

      const now = new Date();
      const sessionId = await ctx.db.transaction(async (tx) => {
        // One in-progress mock per user (hard): starting a new one cancels it.
        await tx
          .update(mockInterviews)
          .set({ status: "cancelled", endedAt: now, endedReason: "cancelled" })
          .where(
            and(
              eq(mockInterviews.userId, ctx.user.id),
              eq(mockInterviews.status, "in_progress"),
            ),
          );
        const [row] = await tx
          .insert(mockInterviews)
          .values({
            userId: ctx.user.id,
            mode: input.mode,
            companyId: company?.id ?? null,
            topic: pick.topic,
            role,
            durationMin: input.durationMin,
            status: "in_progress",
            startedAt: now,
            questionId: q.id,
            problemStatement,
            transcript: [
              { role: "interviewer", text: opener.data.opener, ts: now.getTime() },
            ],
            modelName: aiModelName(),
            usageTokensIn: opener.usage.tokensIn,
            usageTokensOut: opener.usage.tokensOut,
          })
          .returning({ id: mockInterviews.id });
        return row.id;
      });

      return { sessionId, reason: pick.reason };
    }),

  getSession: protectedProcedure.input(sessionIdInput).query(async ({ ctx, input }) => {
    const s = await loadOwnedSession(ctx.db, ctx.user.id, input.sessionId);
    const [q] = s.questionId
      ? await ctx.db
          .select({
            id: questions.id,
            title: questions.title,
            slug: questions.slug,
            difficulty: questions.difficulty,
            tags: questions.tags,
            description: questions.description,
            leetcodeUrl: questions.leetcodeUrl,
          })
          .from(questions)
          .where(eq(questions.id, s.questionId))
          .limit(1)
      : [];
    const [c] = s.companyId
      ? await ctx.db
          .select({ name: companies.name, logoUrl: companies.logoUrl })
          .from(companies)
          .where(eq(companies.id, s.companyId))
          .limit(1)
      : [];

    return {
      id: s.id,
      status: s.status,
      mode: s.mode,
      role: s.role,
      topic: s.topic,
      durationMin: s.durationMin ?? 30,
      startedAt: s.startedAt,
      serverNow: new Date(),
      hardTimeoutMin: env.MOCK_HARD_TIMEOUT_MIN,
      company: c ?? null,
      question: q
        ? {
            id: q.id,
            title: q.title,
            slug: q.slug,
            difficulty: q.difficulty,
            tags: q.tags ?? [],
            descriptionHtml: q.description?.trim() ? q.description : null,
            leetcodeUrl: q.leetcodeUrl,
          }
        : null,
      problemStatement: s.problemStatement,
      transcript: s.transcript ?? [],
      finalCode: s.finalCode,
      language: s.language,
      turnsUsed: candidateTurns(s.transcript),
      maxTurns: MAX_TURNS,
    };
  }),

  /**
   * Run code from the mock room. Same Piston backend + per-user budget as the
   * practice terminal, but never writes `user_question_progress` — a mock
   * must not overwrite the user's saved practice code or bump their streak.
   */
  runCode: protectedProcedure
    .input(
      sessionIdInput.extend({
        language: z.string().min(1),
        code: z.string().max(MAX_CODE_CHARS),
        stdin: z.string().max(MAX_STDIN_CHARS).optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const s = await loadOwnedSession(ctx.db, ctx.user.id, input.sessionId);
      if (s.status !== "in_progress") {
        throw new TRPCError({ code: "BAD_REQUEST", message: "This mock has ended." });
      }
      if (!takeRunToken(ctx.user.id)) {
        throw new TRPCError({
          code: "TOO_MANY_REQUESTS",
          message: "Too many runs — wait a few seconds and try again.",
        });
      }
      await saveCodeSnapshot(ctx.db, s.id, input.code, input.language);
      try {
        return await runPiston({
          language: input.language,
          code: input.code,
          stdin: input.stdin,
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : "unknown error";
        return {
          stdout: "",
          stderr: `Execution failed: ${message}`,
          exitCode: -1,
          timeMs: 0,
          language: input.language,
          version: "",
          ok: false,
        };
      }
    }),

  saveCode: protectedProcedure
    .input(
      sessionIdInput.extend({
        code: z.string().max(MAX_CODE_CHARS),
        language: z.string().min(1),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const s = await loadOwnedSession(ctx.db, ctx.user.id, input.sessionId);
      if (s.status !== "in_progress") return { ok: false };
      await saveCodeSnapshot(ctx.db, s.id, input.code, input.language);
      return { ok: true };
    }),

  /**
   * End the interview and score it synchronously (PRD decision #2). The
   * session is marked completed *before* the AI call, so a feedback failure
   * never strands it in_progress — the report page offers a retry.
   */
  end: protectedProcedure
    .input(
      sessionIdInput.extend({
        reason: z.enum(["user_ended", "time_up"]).default("user_ended"),
        code: z.string().max(MAX_CODE_CHARS).optional(),
        language: z.string().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      let s = await loadOwnedSession(ctx.db, ctx.user.id, input.sessionId);
      if (s.status === "in_progress") {
        const [updated] = await ctx.db
          .update(mockInterviews)
          .set({
            status: "completed",
            endedAt: new Date(),
            endedReason: input.reason,
            ...(input.code !== undefined
              ? { finalCode: input.code, language: input.language ?? s.language }
              : {}),
          })
          .where(eq(mockInterviews.id, s.id))
          .returning();
        s = updated;
      }
      if (s.status !== "completed") {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "This mock was cancelled.",
        });
      }
      try {
        s = await generateFeedback(ctx.db, s, ctx.user.name);
        return { ok: true as const, hasFeedback: !!s.feedback };
      } catch (err) {
        console.error("mock feedback failed", err);
        return {
          ok: false as const,
          hasFeedback: false,
          error: err instanceof Error ? err.message : "Feedback generation failed.",
        };
      }
    }),

  generateFeedback: protectedProcedure
    .input(sessionIdInput)
    .mutation(async ({ ctx, input }) => {
      const s = await loadOwnedSession(ctx.db, ctx.user.id, input.sessionId);
      if (s.status !== "completed") {
        throw new TRPCError({ code: "BAD_REQUEST", message: "End the mock first." });
      }
      try {
        const updated = await generateFeedback(ctx.db, s, ctx.user.name);
        return { hasFeedback: !!updated.feedback };
      } catch (err) {
        aiFailure(err);
      }
    }),

  /**
   * Flag weak-topic questions for revision. Idempotent — the first call
   * records `weakTopicsAppliedAt` + the count; later calls return that count.
   */
  applyWeakTopics: protectedProcedure
    .input(sessionIdInput)
    .mutation(async ({ ctx, input }) => {
      const s = await loadOwnedSession(ctx.db, ctx.user.id, input.sessionId);
      if (s.weakTopicsAppliedAt) {
        return { updatedCount: s.reviseAddedCount ?? 0, alreadyApplied: true };
      }
      const updatedCount = await flagWeakTopicsForRevision(
        ctx.db,
        ctx.user.id,
        s.weakTopics ?? [],
      );
      await ctx.db
        .update(mockInterviews)
        .set({ weakTopicsAppliedAt: new Date(), reviseAddedCount: updatedCount })
        .where(eq(mockInterviews.id, s.id));
      return { updatedCount, alreadyApplied: false };
    }),

  history: protectedProcedure.query(({ ctx }) => historyRows(ctx.db, ctx.user.id, 100)),

  getMock: protectedProcedure
    .input(z.object({ id: z.string().uuid() }))
    .query(async ({ ctx, input }) => {
      const s = await loadOwnedSession(ctx.db, ctx.user.id, input.id);
      const [q] = s.questionId
        ? await ctx.db
            .select({
              id: questions.id,
              title: questions.title,
              difficulty: questions.difficulty,
            })
            .from(questions)
            .where(eq(questions.id, s.questionId))
            .limit(1)
        : [];
      const [c] = s.companyId
        ? await ctx.db
            .select({
              id: companies.id,
              name: companies.name,
              logoUrl: companies.logoUrl,
            })
            .from(companies)
            .where(eq(companies.id, s.companyId))
            .limit(1)
        : [];
      const suggested = s.suggestedQuestionIds?.length
        ? await ctx.db
            .select({
              id: questions.id,
              title: questions.title,
              difficulty: questions.difficulty,
            })
            .from(questions)
            .where(inArray(questions.id, s.suggestedQuestionIds))
        : [];

      return {
        id: s.id,
        status: s.status,
        mode: s.mode,
        role: s.role,
        topic: s.topic,
        durationMin: s.durationMin,
        startedAt: s.startedAt,
        endedAt: s.endedAt,
        endedReason: s.endedReason,
        company: c ?? null,
        question: q ?? null,
        transcript: s.transcript ?? [],
        finalCode: s.finalCode,
        language: s.language,
        feedback: s.feedback,
        overallScore: s.overallScore,
        weakTopics: s.weakTopics ?? [],
        weakTopicsAppliedAt: s.weakTopicsAppliedAt,
        reviseAddedCount: s.reviseAddedCount,
        suggested,
        candidateTurns: candidateTurns(s.transcript),
        modelName: s.modelName,
      };
    }),
});
