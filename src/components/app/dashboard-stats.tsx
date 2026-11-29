"use client";

import { Building2, CalendarDays, CheckCircle2, Code2, FileText, Mic, Trophy } from "lucide-react";
import { StaggerReveal } from "@/components/marketing/reveal";
import { StatCard } from "@/components/app/stat-card";
import { api } from "@/trpc/react";

export function DashboardStats() {
  const { data, isLoading } = api.interview.stats.useQuery();

  if (isLoading || !data) {
    return (
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <div
            key={i}
            className="h-[118px] animate-pulse rounded-[14px] border border-outline-subtle bg-surface-container"
          />
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <StaggerReveal
        className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
        childDelay={0.05}
        startDelay={0.05}
      >
        <StatCard
          icon={<Mic className="h-4 w-4" />}
          label="Interviews"
          value={data.total}
          hint="All interviews you've set up"
        />
        <StatCard
          icon={<CheckCircle2 className="h-4 w-4" />}
          label="Completed"
          value={data.completed}
          hint="Finished with feedback"
        />
        <StatCard
          icon={<Trophy className="h-4 w-4" />}
          label="Average score"
          value={data.avgScore ?? 0}
          suffix={data.avgScore == null ? undefined : "/ 100"}
          hint={data.avgScore == null ? "No scored interviews yet" : "Across completed interviews"}
        />
        <StatCard
          icon={<CalendarDays className="h-4 w-4" />}
          label="This week"
          value={data.thisWeek}
          hint="Last 7 days"
        />
      </StaggerReveal>

      <div className="grid gap-4 sm:grid-cols-3">
        <TypeTile icon={<Building2 className="h-4 w-4" />} label="Company" n={data.byType.company} />
        <TypeTile icon={<FileText className="h-4 w-4" />} label="Resume" n={data.byType.resume} />
        <TypeTile icon={<Code2 className="h-4 w-4" />} label="DSA" n={data.byType.dsa} />
      </div>
    </div>
  );
}

function TypeTile({ icon, label, n }: { icon: React.ReactNode; label: string; n: number }) {
  return (
    <div className="flex items-center justify-between rounded-[14px] border border-outline-subtle bg-surface-container px-5 py-3">
      <span className="flex items-center gap-2 text-[13px] font-medium text-fg-variant">
        <span className="text-fg-muted">{icon}</span>
        {label} interviews
      </span>
      <span className="text-[18px] font-semibold tabular-nums text-fg">{n}</span>
    </div>
  );
}
