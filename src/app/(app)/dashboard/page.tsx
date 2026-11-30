import Link from "next/link";
import { auth, currentUser } from "@clerk/nextjs/server";
import { Play } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { DashboardStats } from "@/components/app/dashboard-stats";
import { RecentInterviews } from "@/components/app/recent-interviews";
import { CompanyPreps } from "@/components/app/company-preps";

/**
 * Dashboard — interview activity at a glance. The server component only
 * greets; the stat row and list are client components fetching via tRPC.
 */
export default async function DashboardPage() {
  await auth.protect();
  const user = await currentUser();
  const firstName = user?.firstName ?? "friend";

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-4xl font-bold">Good to see you, {firstName}.</h1>
          <p className="mt-1 text-[14px] text-fg-variant">
            Here&apos;s how your interview practice is going.
          </p>
        </div>
        <Link href="/practice" className={buttonVariants({ size: "md" })}>
          <Play className="h-3.5 w-3.5" strokeWidth={2} />
          New interview
        </Link>
      </header>

      <DashboardStats />
      <CompanyPreps />
      <RecentInterviews />
    </div>
  );
}
