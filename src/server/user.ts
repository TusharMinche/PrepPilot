/**
 * ensureUser — idempotently create the app-side `users` row for a Clerk
 * session. Called from `protectedProcedure` on the first authenticated hit
 * so every downstream query can safely FK against `users.id` without a
 * pre-provisioning step.
 */
import { eq } from "drizzle-orm";
import { auth, currentUser } from "@clerk/nextjs/server";
import { db } from "@/db";
import { users } from "@/db/schema";

export async function ensureUser() {
  const { userId: clerkId } = await auth();
  if (!clerkId) return null;

  const existing = await db.query.users.findFirst({
    where: eq(users.clerkId, clerkId),
  });
  if (existing) return existing;

  // First authenticated hit for this Clerk user — pull profile from Clerk
  // and create the row. Email is required by the schema; Clerk guarantees
  // at least one email address on an authenticated user.
  const profile = await currentUser();
  const email =
    profile?.emailAddresses.find((e) => e.id === profile.primaryEmailAddressId)
      ?.emailAddress ?? profile?.emailAddresses[0]?.emailAddress;
  if (!email) throw new Error("Clerk user has no email address");

  const [row] = await db
    .insert(users)
    .values({
      clerkId,
      email,
      name:
        [profile?.firstName, profile?.lastName].filter(Boolean).join(" ") ||
        null,
      avatarUrl: profile?.imageUrl ?? null,
    })
    .onConflictDoNothing({ target: users.clerkId })
    .returning();

  // If a concurrent request beat us to it, fetch the winner's row.
  return (
    row ??
    (await db.query.users.findFirst({ where: eq(users.clerkId, clerkId) }))!
  );
}
