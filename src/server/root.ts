import { createTRPCRouter, publicProcedure } from "./trpc";
import { z } from "zod";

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
});

export type AppRouter = typeof appRouter;
