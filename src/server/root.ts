import { z } from "zod";
import { createTRPCRouter, publicProcedure } from "./trpc";
import { dsaRouter } from "./routers/dsa";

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
});

export type AppRouter = typeof appRouter;
