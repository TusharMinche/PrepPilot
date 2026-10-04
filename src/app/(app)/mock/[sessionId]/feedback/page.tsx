import { FeedbackView } from "./feedback-view";

export const metadata = { title: "Mock feedback · PrepPilot" };

/** /mock/[sessionId]/feedback — the scored report for one mock. */
export default async function MockFeedbackPage({
  params,
}: {
  params: Promise<{ sessionId: string }>;
}) {
  const { sessionId } = await params;
  return <FeedbackView sessionId={sessionId} />;
}
