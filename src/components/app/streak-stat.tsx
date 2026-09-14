"use client";

import { Flame } from "lucide-react";
import { api } from "@/trpc/react";
import { StatCard } from "@/components/app/stat-card";

/**
 * Dashboard's Streak tile. Reads stats.getStreak; hint shows the all-time best
 * if the current streak isn't your record.
 */
export function StreakStat() {
  const { data } = api.stats.getStreak.useQuery();
  const current = data?.current ?? 0;
  const best = data?.best ?? 0;
  const hint =
    best === 0
      ? "Solve one to start"
      : current === best && current > 0
        ? "Your best streak"
        : `Best: ${best}`;

  return (
    <StatCard
      icon={<Flame className="h-4 w-4" strokeWidth={1.75} />}
      label="Current streak"
      value={current}
      suffix={current === 1 ? "day" : "days"}
      hint={hint}
      accent={current > 0 ? "warning" : undefined}
    />
  );
}
