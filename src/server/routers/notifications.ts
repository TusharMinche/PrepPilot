import { z } from "zod";
import { eq } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { createTRPCRouter, protectedProcedure } from "../trpc";
import { users } from "@/db/schema";
import { inngest } from "@/server/inngest/client";
import { env } from "@/env";

/*
 * Notification preferences + a dev-only "send test email" trigger.
 *
 * Prefs shape mirrors what the schema JSON column already types:
 *   email + push channel switches, plus per-event toggles for daily plan,
 *   revision reminder, weekly report, mock reminder, and streak-at-risk.
 * Missing values default to TRUE server-side so users are opted-in until
 * they explicitly opt out — matches the "email + revisionReminder default
 * ON" logic in the Inngest recipient query.
 */
const eventKeys = z.object({
  dailyPlan: z.boolean(),
  revisionReminder: z.boolean(),
  weeklyReport: z.boolean(),
  mockReminder: z.boolean(),
  streakAtRisk: z.boolean(),
});

const prefsSchema = z.object({
  email: z.boolean(),
  push: z.boolean(),
  quietHoursStart: z.string().optional(),
  quietHoursEnd: z.string().optional(),
  events: eventKeys,
});

const DEFAULTS = {
  email: true,
  push: false,
  events: {
    dailyPlan: true,
    revisionReminder: true,
    weeklyReport: true,
    mockReminder: true,
    streakAtRisk: true,
  },
} as const;

export const notificationsRouter = createTRPCRouter({
  /** Merge stored prefs with defaults so the UI never has to guess. */
  getPrefs: protectedProcedure.query(async ({ ctx }) => {
    // Column is jsonb + nullable, so it's `PrefsShape | null` per Drizzle.
    // The ?? {} fallback loses the shape, so cast explicitly.
    type PrefsShape = NonNullable<typeof ctx.user.notificationPrefs>;
    const stored = (ctx.user.notificationPrefs ?? {}) as Partial<PrefsShape>;
    const storedEvents = (stored.events ?? {}) as Partial<PrefsShape["events"]>;
    return {
      email: stored.email ?? DEFAULTS.email,
      push: stored.push ?? DEFAULTS.push,
      quietHoursStart: stored.quietHoursStart,
      quietHoursEnd: stored.quietHoursEnd,
      events: {
        dailyPlan: storedEvents.dailyPlan ?? DEFAULTS.events.dailyPlan,
        revisionReminder:
          storedEvents.revisionReminder ?? DEFAULTS.events.revisionReminder,
        weeklyReport:
          storedEvents.weeklyReport ?? DEFAULTS.events.weeklyReport,
        mockReminder:
          storedEvents.mockReminder ?? DEFAULTS.events.mockReminder,
        streakAtRisk:
          storedEvents.streakAtRisk ?? DEFAULTS.events.streakAtRisk,
      },
    };
  }),

  updatePrefs: protectedProcedure
    .input(prefsSchema)
    .mutation(async ({ ctx, input }) => {
      await ctx.db
        .update(users)
        .set({ notificationPrefs: input, updatedAt: new Date() })
        .where(eq(users.id, ctx.user.id));
      return { ok: true };
    }),

  /**
   * Fires a single 'notifications/user.email' event for the current user so
   * you can preview an email in your inbox without waiting for the daily
   * cron. Uses the "test" type — the worker treats it like daily_revision
   * but always sends (no skip on empty queue) and subjects it with [Test].
   */
  sendTestEmail: protectedProcedure.mutation(async ({ ctx }) => {
    if (!env.RESEND_API_KEY) {
      throw new TRPCError({
        code: "PRECONDITION_FAILED",
        message: "RESEND_API_KEY is not set — cannot send test email.",
      });
    }
    await inngest.send({
      name: "notifications/user.email",
      data: { userId: ctx.user.id, type: "test" },
    });
    return { ok: true };
  }),
});
