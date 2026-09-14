"use client";

import { Clock3 } from "lucide-react";
import Link from "next/link";
import { api } from "@/trpc/react";
import { StatCard } from "@/components/app/stat-card";

/**
 * Dashboard's live "Revision due today" tile. Reads dsa.revision.getCount
 * (server-computed, capped at 10) and links to /dsa/revise. Rendered inside
 * StaggerReveal on the dashboard, same visual weight as the other stat tiles.
 *
 * Hint copy shifts based on state so the tile does double duty as a call to
 * action when there's work to do.
 */
export function RevisionDueStat() {
  const { data } = api.dsa.revision.getCount.useQuery();
  const count = data?.count ?? 0;
  const cap = data?.cap ?? 10;
  const hint =
    count === 0
      ? "Nothing due today"
      : count >= cap
        ? `Capped at ${cap} per day`
        : `${count === 1 ? "1 item" : `${count} items`} to revisit`;

  return (
    <Link href="/dsa/revise" className="block">
      <StatCard
        icon={<Clock3 className="h-4 w-4" strokeWidth={1.75} />}
        label="Revision due"
        value={count}
        hint={hint}
        accent={count > 0 ? "warning" : undefined}
      />
    </Link>
  );
}
