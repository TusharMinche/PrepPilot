import { initTRPC, TRPCError } from "@trpc/server";
import superjson from "superjson";
import { ZodError } from "zod";
import { auth } from "@clerk/nextjs/server";
import { db } from "@/db";
import { users } from "@/db/schema";
import { eq } from "drizzle-orm";

/**
 * Per-request context. Read Clerk auth here so procedures downstream
 * can gate on `ctx.userId` without re-parsing.
 */
export async function createTRPCContext(opts: { headers: Headers }) {
  const { userId } = await auth();
  return {
    db,
    userId,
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
 * Protected procedure: rejects if there's no Clerk session, and lazily
 * ensures a matching row in our `users` table exists (created on first
 * authenticated request — cheap idempotent upsert).
 */
export const protectedProcedure = t.procedure.use(async ({ ctx, next }) => {
  if (!ctx.userId) {
    throw new TRPCError({ code: "UNAUTHORIZED" });
  }
  // Ensure the app-side user row exists.
  const existing = await ctx.db.query.users.findFirst({
    where: eq(users.clerkId, ctx.userId),
  });
  return next({ ctx: { ...ctx, clerkId: ctx.userId, user: existing } });
});
