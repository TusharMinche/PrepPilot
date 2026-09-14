"use client";

import { Target } from "lucide-react";
import { api } from "@/trpc/react";
import { StatCard } from "@/components/app/stat-card";

/**
 * Dashboard's Solved-this-week tile. Hint shows week-over-week delta:
 *  - percent when both weeks are > 0 ("+40% vs last week")
 *  - absolute when the baseline was 0 ("+3 vs last week" / "first solves")
 */
export function SolvedWeekStat() {
  const { data } = api.stats.getSolvedThisWeek.useQuery();
  const count = data?.thisWeek ?? 0;
  const deltaPct = data?.deltaPct;
  const deltaAbs = data?.deltaAbs ?? 0;

  let hint: string;
  if (deltaPct !== null && deltaPct !== undefined) {
    hint =
      deltaPct === 0
        ? "Same as last week"
        : `${deltaPct > 0 ? "+" : ""}${deltaPct}% vs last week`;
  } else if (count === 0) {
    hint = "Nothing yet this week";
  } else {
    hint = `First ${count === 1 ? "solve" : "solves"} this week`;
  }

  return (
    <StatCard
      icon={<Target className="h-4 w-4" strokeWidth={1.75} />}
      label="Solved this week"
      value={count}
      hint={hint}
      accent={deltaAbs > 0 ? "primary" : undefined}
    />
  );
}
