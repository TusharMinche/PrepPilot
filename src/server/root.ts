import { createTRPCRouter } from "./trpc";
import { interviewRouter } from "./routers/interview";
import { prepRouter } from "./routers/prep";

/** Root router. Register feature routers here. */
export const appRouter = createTRPCRouter({
  interview: interviewRouter,
  prep: prepRouter,
});

export type AppRouter = typeof appRouter;
