import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { appRouter } from "@/server/root";
import { createTRPCContext } from "@/server/trpc";
import { LiveRoom } from "./live-room";

/**
 * Live mock room — fullscreen (practice route group: no sidebar/topbar).
 * Loads the session server-side; a finished mock goes to its report, a
 * cancelled one back to the lobby.
 */
export default async function MockRoomPage({
  params,
}: {
  params: Promise<{ sessionId: string }>;
}) {
  const { sessionId } = await params;
  const ctx = await createTRPCContext({ headers: new Headers(await headers()) });
  const caller = appRouter.createCaller(ctx);

  let session;
  try {
    session = await caller.mock.getSession({ sessionId });
  } catch {
    notFound();
  }

  if (session.status === "completed") redirect(`/mock/${sessionId}/feedback`);
  if (session.status !== "in_progress") redirect("/mock");

  return <LiveRoom session={session} />;
}
