import { auth } from "@clerk/nextjs/server";
import { format } from "date-fns";
import { DashboardStats } from "@/components/app/dashboard-stats";
import { RecentInterviews } from "@/components/app/recent-interviews";
import { CompanyPreps } from "@/components/app/company-preps";

/** Dashboard — interview activity at a glance. */
export default async function DashboardPage() {
  await auth.protect();

  return (
    <div className="mx-auto max-w-6xl space-y-8">
      <header>
        <h1 className="text-[32px] font-medium leading-tight tracking-[-0.01em]">Dashboard</h1>
        <p className="mt-1 text-[14px] text-fg-variant">{format(new Date(), "MMMM yyyy")}</p>
      </header>

      <DashboardStats />
      <CompanyPreps />
      <RecentInterviews />
    </div>
  );
}
