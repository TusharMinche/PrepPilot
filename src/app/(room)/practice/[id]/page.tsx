import { auth } from "@clerk/nextjs/server";
import { InterviewRoom } from "./room";

export default async function InterviewRoomPage({ params }: { params: Promise<{ id: string }> }) {
  await auth.protect();
  const { id } = await params;
  return <InterviewRoom id={id} />;
}
