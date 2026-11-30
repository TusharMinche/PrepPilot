import { auth } from "@clerk/nextjs/server";
import { CompanyHub } from "./company-hub";

export default async function CompanyPrepPage({ params }: { params: Promise<{ prepId: string }> }) {
  await auth.protect();
  const { prepId } = await params;
  return <CompanyHub id={prepId} />;
}
