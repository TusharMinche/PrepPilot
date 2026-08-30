import { auth, currentUser } from "@clerk/nextjs/server";
import { Flame, Target, Clock3, Sparkles } from "lucide-react";

export default async function DashboardPage() {
  await auth.protect();
  const user = await currentUser();
  const firstName = user?.firstName ?? "friend";

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <header className="flex items-start justify-between">
        <div>
          <h1 className="text-4xl font-bold tracking-tight">
            Good to see you, {firstName}.
          </h1>
          <p className="mt-1 text-[14px] text-fg-variant">
            Here&apos;s your preparation status.
          </p>
        </div>
        <div className="rounded-full border border-outline-subtle px-3 py-1 text-[11px] uppercase tracking-[0.06em] text-fg-variant">
          Target: Not set
        </div>
      </header>

      {/* Stat row */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          icon={Flame}
          label="Current streak"
          value="0"
          suffix="days"
          hint="Best: 0"
        />
        <StatCard
          icon={Target}
          label="Solved this week"
          value="0"
          hint="+0% vs last week"
        />
        <StatCard
          icon={Clock3}
          label="Revision due"
          value="0"
          hint="Nothing due today"
        />
        <StatCard
          icon={Sparkles}
          label="Readiness score"
          value="—"
          hint="Complete onboarding"
        />
      </div>

      <div className="rounded-[14px] border border-outline-subtle bg-surface-container p-6">
        <h2 className="text-[18px] font-semibold">Today&apos;s plan</h2>
        <p className="mt-2 text-[13px] text-fg-variant">
          Once you finish onboarding and enroll in a sheet, your daily plan
          will show up here — new questions, revision, and system design in
          the order you should tackle them.
        </p>
      </div>
    </div>
  );
}

function StatCard({
  icon: Icon,
  label,
  value,
  suffix,
  hint,
}: {
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  label: string;
  value: string;
  suffix?: string;
  hint?: string;
}) {
  return (
    <div className="rounded-[14px] border border-outline-subtle bg-surface-container p-5">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-fg-muted">
          {label}
        </span>
        <Icon className="h-4 w-4 text-fg-muted" strokeWidth={1.75} />
      </div>
      <div className="mt-3 flex items-baseline gap-1.5">
        <span className="text-4xl font-bold tracking-tight">{value}</span>
        {suffix ? (
          <span className="text-[12px] text-fg-muted">{suffix}</span>
        ) : null}
      </div>
      {hint ? (
        <p className="mt-1 text-[12px] text-fg-muted">{hint}</p>
      ) : null}
    </div>
  );
}
