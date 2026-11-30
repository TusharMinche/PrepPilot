import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import { appRouter } from "@/server/root";
import { createTRPCContext } from "@/server/trpc";
import { env } from "@/env";

// Feedback (up to ~2.5 min on free-tier retries) and company research
// (~1 min) run in `after()`, which shares this route's time limit.
export const maxDuration = 300;

const handler = (req: Request) =>
  fetchRequestHandler({
    endpoint: "/api/trpc",
    req,
    router: appRouter,
    createContext: () => createTRPCContext({ headers: req.headers }),
    onError:
      env.NODE_ENV === "development"
        ? ({ path, error }) => {
            console.error(`❌ tRPC error on ${path}:`, error);
          }
        : undefined,
  });

export { handler as GET, handler as POST };
