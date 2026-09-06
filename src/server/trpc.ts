import { initTRPC, TRPCError } from "@trpc/server";
import superjson from "superjson";
import { ZodError } from "zod";
import { auth } from "@clerk/nextjs/server";
import { db } from "@/db";
import { ensureUser } from "./user";

/**
 * Per-request context. Read Clerk auth here so procedures downstream
 * can gate on `ctx.userId` without re-parsing.
 */
export async function createTRPCContext(opts: { headers: Headers }) {
  const { userId } = await auth();
  return {
    db,
    clerkId: userId,
    headers: opts.headers,
  };
}
type Context = Awaited<ReturnType<typeof createTRPCContext>>;

const t = initTRPC.context<Context>().create({
  transformer: superjson,
  errorFormatter({ shape, error }) {
    return {
      ...shape,
      data: {
        ...shape.data,
        zodError:
          error.cause instanceof ZodError ? error.cause.flatten() : null,
      },
    };
  },
});

export const createTRPCRouter = t.router;
export const createCallerFactory = t.createCallerFactory;
export const publicProcedure = t.procedure;

/**
 * Protected procedure: rejects if there's no Clerk session, and auto-provisions
 * a matching row in our `users` table on first hit. Downstream procedures can
 * rely on `ctx.user.id` for all FK writes.
 */
export const protectedProcedure = t.procedure.use(async ({ ctx, next }) => {
  if (!ctx.clerkId) throw new TRPCError({ code: "UNAUTHORIZED" });
  const user = await ensureUser();
  if (!user) throw new TRPCError({ code: "UNAUTHORIZED" });
  return next({ ctx: { ...ctx, user } });
});
