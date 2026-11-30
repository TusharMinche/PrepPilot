import { auth } from "@clerk/nextjs/server";
import { FeedbackView } from "./feedback-view";

export default async function FeedbackPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  await auth.protect();
  const { id } = await params;
  const { tab } = await searchParams;
  return <FeedbackView id={id} initialTab={tab === "transcript" ? "transcript" : "questions"} />;
}
