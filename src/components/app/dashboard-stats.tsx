"use client";

import { StatCard } from "@/components/app/stat-card";
import { api } from "@/trpc/react";

export function DashboardStats() {
  const { data, isLoading } = api.interview.stats.useQuery();

  if (isLoading || !data) {
    return (
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="h-[124px] animate-pulse rounded-[14px] border border-outline-subtle bg-surface-container" />
        ))}
      </div>
    );
  }

  const { company, resume, dsa } = data.byType;
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <StatCard
        label="Interviews"
        value={data.total}
        hint={`${company} company · ${resume} resume · ${dsa} DSA`}
      />
      <StatCard label="Completed" value={data.completed} hint={`of ${data.total} started`} />
      <StatCard
        label="Average score"
        value={data.avgScore}
        suffix="/ 100"
        hint={data.avgScore == null ? "No scored interviews yet" : "Across scored interviews"}
      />
      <StatCard label="This week" value={data.thisWeek} hint="Interviews in the last 7 days" />
    </div>
  );
}
