"use client";

import { CheckCircle2 } from "lucide-react";
import { api } from "@/trpc/react";
import { StatCard } from "@/components/app/stat-card";

/**
 * Dashboard's Total-solved tile — cumulative progress across every enrolled
 * sheet. The number always goes up as you solve, so this is the "sense of
 * momentum" tile that pairs with Streak (habit) and Solved-this-week (recent
 * effort).
 */
export function TotalSolvedStat() {
  const { data } = api.stats.getTotalSolved.useQuery();
  const solved = data?.solved ?? 0;
  const total = data?.total ?? 0;
  const pct = data?.pct ?? 0;

  const hint =
    total === 0
      ? "Enroll in a sheet to start"
      : `${pct}% of ${total.toLocaleString()} across your sheets`;

  return (
    <StatCard
      icon={<CheckCircle2 className="h-4 w-4" strokeWidth={1.75} />}
      label="Total solved"
      value={solved}
      hint={hint}
      accent={pct >= 25 ? "primary" : undefined}
    />
  );
}
