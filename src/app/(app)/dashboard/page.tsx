import { auth, currentUser } from "@clerk/nextjs/server";
import { Flame, Target, Clock3, Sparkles } from "lucide-react";
import { StatCard } from "@/components/app/stat-card";
import { StaggerReveal } from "@/components/marketing/reveal";

const iconClass = "h-4 w-4";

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

      {/* Stat row — staggered mount. Icons are pre-rendered as elements
          because StatCard is a client component and can't receive a
          component reference across the server→client boundary. */}
      <StaggerReveal
        className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
        childDelay={0.05}
        startDelay={0.05}
      >
        <StatCard
          icon={<Flame className={iconClass} strokeWidth={1.75} />}
          label="Current streak"
          value={0}
          suffix="days"
          hint="Best: 0"
        />
        <StatCard
          icon={<Target className={iconClass} strokeWidth={1.75} />}
          label="Solved this week"
          value={0}
          hint="+0% vs last week"
        />
        <StatCard
          icon={<Clock3 className={iconClass} strokeWidth={1.75} />}
          label="Revision due"
          value={0}
          hint="Nothing due today"
          accent="warning"
        />
        <StatCard
          icon={<Sparkles className={iconClass} strokeWidth={1.75} />}
          label="Readiness score"
          value={0}
          hint="Complete onboarding"
        />
      </StaggerReveal>

      <div className="rounded-[14px] border border-outline-subtle bg-surface-container p-6">
        <h2 className="text-[18px] font-semibold">Today&apos;s plan</h2>
        <p className="mt-2 text-[13px] leading-relaxed text-fg-variant">
          Once you finish onboarding and enroll in a sheet, your daily plan
          will show up here — new questions, revision, and system design in
          the order you should tackle them.
        </p>
      </div>
    </div>
  );
}
