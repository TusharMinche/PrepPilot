import { auth, currentUser } from "@clerk/nextjs/server";
import { StreakStat } from "@/components/app/streak-stat";
import { SolvedWeekStat } from "@/components/app/solved-week-stat";
import { RevisionDueStat } from "@/components/app/revision-due-stat";
import { TotalSolvedStat } from "@/components/app/total-solved-stat";
import { TodaysPlan } from "@/components/app/todays-plan";
import { StaggerReveal } from "@/components/marketing/reveal";

/**
 * Dashboard — every tile below is real data now. Server component only
 * greets the user; every widget below is a client component that queries
 * its own slice via tRPC so it can show loading/skeleton states individually.
 */
export default async function DashboardPage() {
  await auth.protect();
  const user = await currentUser();
  const firstName = user?.firstName ?? "friend";

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <header className="flex items-start justify-between">
        <div>
          <h1 className="text-4xl font-bold">Good to see you, {firstName}.</h1>
          <p className="mt-1 text-[14px] text-fg-variant">
            Here&apos;s your preparation status.
          </p>
        </div>
        <div className="rounded-full border border-outline-subtle bg-surface-container-low px-3 py-1 text-[11px] uppercase tracking-[0.06em] text-fg-variant">
          Target: Not set
        </div>
      </header>

      {/* Stat row — staggered mount */}
      <StaggerReveal
        className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
        childDelay={0.05}
        startDelay={0.05}
      >
        <StreakStat />
        <SolvedWeekStat />
        <RevisionDueStat />
        <TotalSolvedStat />
      </StaggerReveal>

      <TodaysPlan />
    </div>
  );
}
