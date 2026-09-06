import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { appRouter } from "@/server/root";
import { createTRPCContext } from "@/server/trpc";
import { PracticeView } from "./practice-view";

/**
 * Server entry for the fullscreen practice page. Prefetches question meta +
 * the stored description via a server-side tRPC caller, then hands both to the
 * client view. A bad/unknown id (or a fetch failure) → 404 rather than a crash.
 */
export default async function PracticePage({
  params,
}: {
  params: Promise<{ questionId: string }>;
}) {
  const { questionId } = await params;

  const ctx = await createTRPCContext({ headers: new Headers(await headers()) });
  const caller = appRouter.createCaller(ctx);

  let meta;
  let description;
  try {
    [meta, description] = await Promise.all([
      caller.dsa.question.getById({ questionId }),
      caller.dsa.question.getDescription({ questionId }),
    ]);
  } catch {
    notFound();
  }

  return <PracticeView meta={meta} description={description} />;
}
