"use client";

import Link from "next/link";
import { Building2, Plus } from "lucide-react";
import { ROUND_META, ROUND_ORDER } from "@/lib/rounds";
import { cn } from "@/lib/utils";
import { api } from "@/trpc/react";

/** Dashboard: the companies you're preparing for and how far each one is. */
export function CompanyPreps() {
  const { data } = api.prep.list.useQuery();
  if (!data?.length) return null;

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-[15px] font-semibold">Your companies</h2>
        <Link href="/practice" className="inline-flex items-center gap-1 text-[13px] font-medium text-primary hover:underline">
          <Plus className="h-3.5 w-3.5" /> Add company
        </Link>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {data.map((p) => {
          // Latest score per voice round taken so far.
          const latest = new Map<string, number | null>();
          for (const i of p.interviews) {
            if (i.status === "completed" && !latest.has(i.round)) latest.set(i.round, i.score);
          }
          const open = p.interviews.some((i) => i.status === "scheduled" || i.status === "in_progress");
          return (
            <Link
              key={p.id}
              href={`/practice/company/${p.id}`}
              className="rounded-[14px] border border-outline-subtle bg-surface-container p-4 hover:border-outline"
            >
              <div className="flex items-start gap-3">
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-md bg-surface-container-high text-fg-variant">
                  <Building2 className="h-4 w-4" strokeWidth={1.75} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[15px] font-semibold text-fg">{p.company}</p>
                  <p className="truncate text-[12px] text-fg-muted">
                    {p.role} · {p.experience}
                  </p>
                </div>
                {p.researchStatus === "pending" ? (
                  <span className="text-[11px] text-fg-muted">Researching…</span>
                ) : open ? (
                  <span className="rounded-full bg-warning/15 px-2 py-0.5 text-[11px] font-medium text-warning">
                    In progress
                  </span>
                ) : null}
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {ROUND_ORDER.filter((k) => ROUND_META[k].live || latest.has(k)).map((k) => {
                  const score = latest.get(k);
                  return (
                    <span
                      key={k}
                      className={cn(
                        "rounded-full px-2 py-0.5 text-[11px] font-medium",
                        score == null
                          ? "bg-surface-container-high text-fg-muted"
                          : score >= 80
                            ? "bg-success/15 text-success"
                            : score >= 60
                              ? "bg-warning/15 text-warning"
                              : "bg-danger/15 text-danger",
                      )}
                    >
                      {ROUND_META[k].short}
                      {score != null ? ` ${score}` : latest.has(k) ? " ✓" : ""}
                    </span>
                  );
                })}
              </div>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
