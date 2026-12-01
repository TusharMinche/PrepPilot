"use client";

import Link from "next/link";
import { Plus } from "lucide-react";
import { ROUND_META } from "@/lib/rounds";
import { cn } from "@/lib/utils";
import { api } from "@/trpc/react";

/** Dashboard: the companies you're preparing for and how far each one is. */
export function CompanyPreps() {
  const { data } = api.prep.list.useQuery();
  if (!data?.length) return null;

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-[15px] font-medium">Your companies</h2>
        <Link href="/practice" className="inline-flex items-center gap-1 text-[13px] font-medium text-primary-ink hover:underline">
          <Plus className="h-3.5 w-3.5" strokeWidth={1.5} /> Add company
        </Link>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {data.map((p) => {
          const r = p.readiness;
          const open = p.interviews.some((i) => i.status === "scheduled" || i.status === "in_progress");
          return (
            <Link
              key={p.id}
              href={`/practice/company/${p.id}`}
              className="rounded-[14px] border border-outline-subtle bg-surface-container p-5 [transition:border-color_var(--dur-hover)_var(--ease-out)] hover:border-outline"
            >
              <div className="flex items-start gap-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[15px] font-medium text-fg">{p.company}</p>
                  <p className="truncate text-[12px] text-fg-muted">
                    {p.role} · {p.experience}
                  </p>
                </div>
                {p.researchStatus === "pending" ? (
                  <span className="text-[12px] text-fg-muted">Researching…</span>
                ) : open ? (
                  <span className="flex items-center gap-1.5 text-[12px] text-fg-variant">
                    <span className="h-1.5 w-1.5 rounded-full bg-primary" /> In progress
                  </span>
                ) : null}
              </div>
              {r ? (
                <p className="mt-4 flex items-baseline gap-2">
                  <span className="text-[28px] font-medium leading-none tabular-nums text-primary-ink">{r.score}%</span>
                  <span className="text-[13px] text-fg-variant">{r.band}</span>
                </p>
              ) : null}
              <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-1.5 text-[13px]">
                {(r?.rounds ?? []).map(({ kind: k, score }) => {
                  return (
                    <div key={k} className="flex items-baseline justify-between gap-2">
                      <dt className="text-fg-variant">{ROUND_META[k].short}</dt>
                      <dd
                        className={cn(
                          "font-mono tabular-nums",
                          score == null
                            ? "text-fg-muted"
                            : score >= 70
                              ? "text-success"
                              : score >= 55
                                ? "text-warning"
                                : "text-danger",
                        )}
                      >
                        {score ?? "—"}
                      </dd>
                    </div>
                  );
                })}
              </dl>
              {r?.next ? (
                <p className="mt-4 border-t border-outline-subtle pt-3 text-[12px] text-fg-muted">
                  Next: <span className="text-fg-variant">{ROUND_META[r.next.kind].label}</span>
                </p>
              ) : null}
            </Link>
          );
        })}
      </div>
    </section>
  );
}
