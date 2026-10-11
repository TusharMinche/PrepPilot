import { z } from "zod";
import { createTRPCRouter, publicProcedure } from "./trpc";
import { dsaRouter } from "./routers/dsa";
import { statsRouter } from "./routers/stats";
import { notificationsRouter } from "./routers/notifications";
import { leetcodeRouter } from "./routers/leetcode";
import { mockRouter } from "./routers/mock";

/**
 * Root router. Register feature routers here as we build them
 * (dsa, sysdesign, mock, roadmap, ...).
 */
export const appRouter = createTRPCRouter({
  health: publicProcedure
    .input(z.object({ name: z.string().optional() }).optional())
    .query(({ input }) => ({
      ok: true,
      greeting: `Hello, ${input?.name ?? "world"}`,
      ts: Date.now(),
    })),
  dsa: dsaRouter,
  stats: statsRouter,
  notifications: notificationsRouter,
  leetcode: leetcodeRouter,
  mock: mockRouter,
});

export type AppRouter = typeof appRouter;
