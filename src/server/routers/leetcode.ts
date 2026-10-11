/**
 * LeetCode account linking + sync status.
 *
 *   leetcode.getStatus    — current linked username, counts, last sync
 *   leetcode.linkUsername — set + verify (via LC GraphQL) + stamp verifiedAt
 *   leetcode.unlink       — drop the link; already-synced progress remains
 *   leetcode.syncNow      — queue an on-demand sync via Inngest (debounced)
 *
 * The periodic sync is driven by Inngest crons (see server/inngest/functions.ts).
 */
import { z } from "zod";
import { and, eq, sql } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { createTRPCRouter, protectedProcedure } from "../trpc";
import { users } from "@/db/schema";
import { verifyUsername, LcError } from "@/server/leetcode";
import { inngest } from "@/server/inngest/client";

// LC usernames are 3-25 chars, letters/digits/hyphens/underscores.
const USERNAME_RE = /^[A-Za-z0-9_-]{3,25}$/;

export const leetcodeRouter = createTRPCRouter({
  /** Current link state + a count of questions auto-solved via LC sync. */
  getStatus: protectedProcedure.query(async ({ ctx }) => {
    const [row] = await ctx.db.execute<{
      username: string | null;
      verified_at: Date | null;
      last_synced_at: Date | null;
      auto_solved_count: number;
    }>(sql`
      SELECT
        u.leetcode_username                                    AS username,
        u.leetcode_verified_at                                 AS verified_at,
        u.leetcode_last_synced_at                              AS last_synced_at,
        (
          SELECT COUNT(*)::int FROM user_question_progress uqp
          WHERE uqp.user_id = ${ctx.user.id} AND uqp.solved = TRUE
        )                                                      AS auto_solved_count
      FROM users u WHERE u.id = ${ctx.user.id}
    `);
    return {
      username: row?.username ?? null,
      verifiedAt: row?.verified_at ?? null,
      lastSyncedAt: row?.last_synced_at ?? null,
      // Count ALL solved for now; a dedicated `source=leetcode` column could
      // split it later. Good enough for the Settings UI progress line.
      autoSolvedCount: Number(row?.auto_solved_count ?? 0),
    };
  }),

  /**
   * Set the user's LC username. We verify by calling the public GraphQL —
   * a wrong username comes back as `matchedUser: null` and we reject it so
   * we never kick off a sync against a profile that doesn't exist.
   */
  linkUsername: protectedProcedure
    .input(
      z.object({
        username: z
          .string()
          .trim()
          .regex(USERNAME_RE, "Letters, digits, _ and - only (3-25 chars)"),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      try {
        const profile = await verifyUsername(input.username);
        await ctx.db
          .update(users)
          .set({
            leetcodeUsername: input.username,
            leetcodeVerifiedAt: new Date(),
            // Clear lastSyncedAt so the next sync starts fresh.
            leetcodeLastSyncedAt: null,
            updatedAt: new Date(),
          })
          .where(eq(users.id, ctx.user.id));
        // Kick a sync immediately so the first visit shows progress fast.
        await inngest.send({
          name: "leetcode/sync.user",
          data: { userId: ctx.user.id },
        });
        return { ok: true, profile };
      } catch (err) {
        if (err instanceof LcError && err.code === "NOT_FOUND") {
          throw new TRPCError({
            code: "NOT_FOUND",
            message: err.message,
          });
        }
        if (err instanceof LcError && err.code === "RATE_LIMITED") {
          throw new TRPCError({
            code: "TOO_MANY_REQUESTS",
            message: "LeetCode is rate-limiting us — try again in a minute.",
          });
        }
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: err instanceof Error ? err.message : "LC lookup failed",
        });
      }
    }),

  unlink: protectedProcedure.mutation(async ({ ctx }) => {
    await ctx.db
      .update(users)
      .set({
        leetcodeUsername: null,
        leetcodeVerifiedAt: null,
        leetcodeLastSyncedAt: null,
        updatedAt: new Date(),
      })
      .where(eq(users.id, ctx.user.id));
    return { ok: true };
  }),

  /**
   * Queue an on-demand sync. The Inngest worker is idempotent + handles
   * dedup (concurrency: 1 per userId), so hammering this button just no-ops
   * after the first call.
   */
  syncNow: protectedProcedure.mutation(async ({ ctx }) => {
    const [{ username }] = await ctx.db.execute<{ username: string | null }>(sql`
      SELECT leetcode_username AS username FROM users WHERE id = ${ctx.user.id}
    `);
    if (!username) {
      throw new TRPCError({
        code: "PRECONDITION_FAILED",
        message: "Link a LeetCode username first.",
      });
    }
    await inngest.send({
      name: "leetcode/sync.user",
      data: { userId: ctx.user.id },
    });
    return { ok: true };
  }),
});
