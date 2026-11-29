import { createTRPCRouter } from "./trpc";
import { interviewRouter } from "./routers/interview";

/** Root router. Register feature routers here. */
export const appRouter = createTRPCRouter({
  interview: interviewRouter,
});

export type AppRouter = typeof appRouter;
