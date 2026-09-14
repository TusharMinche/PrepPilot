"use client";

import Link from "next/link";
import { ArrowRight, Clock3, PlayCircle } from "lucide-react";
import { api } from "@/trpc/react";
import { DifficultyPill } from "@/components/ui/difficulty-pill";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * Dashboard's "Today's plan" widget. Two sections:
 *  - Revision due today (count + CTA to /dsa/revise)
 *  - Next up (up to 5 unstarted questions from any enrolled sheet)
 *
 * Skeleton shows immediately so the widget never blocks paint.
 */
export function TodaysPlan() {
  const { data, isLoading } = api.stats.getTodaysPlan.useQuery();
  const revisionDue = data?.revisionDue ?? 0;
  const nextUp = data?.nextUp ?? [];

  return (
    <div className="rounded-[14px] border border-outline-subtle bg-surface-container p-6">
      <div className="flex items-center justify-between">
        <h2 className="text-[18px] font-semibold text-fg">Today&apos;s plan</h2>
        <span className="text-[11px] font-medium uppercase tracking-[0.06em] text-fg-muted">
          Freshly generated
        </span>
      </div>

      {/* Revision card */}
      <Link
        href="/dsa/revise"
        className={cn(
          "mt-4 flex items-center gap-3 rounded-md border border-outline-subtle bg-surface-container-low p-3",
          "[transition:border-color_var(--dur-hover)_var(--ease-out),background-color_var(--dur-hover)_var(--ease-out)]",
          "hover:border-outline hover:bg-surface-container-high",
          revisionDue > 0 ? "border-l-2 border-l-warning/70" : "",
        )}
      >
        <div
          className={cn(
            "grid h-8 w-8 place-items-center rounded-md",
            revisionDue > 0
              ? "bg-warning/15 text-warning"
              : "bg-surface-container text-fg-muted",
          )}
        >
          <Clock3 className="h-4 w-4" strokeWidth={1.75} />
        </div>
        <div className="flex-1">
          <div className="text-[14px] font-medium text-fg">
            {revisionDue === 0
              ? "Nothing due for revision"
              : `${revisionDue} ${revisionDue === 1 ? "question" : "questions"} to revise`}
          </div>
          <div className="text-[12px] text-fg-muted">
            {revisionDue === 0
              ? "Come back tomorrow — the 7d and 30d windows will surface more."
              : "Oldest signal first. Tap to open your queue."}
          </div>
        </div>
        {revisionDue > 0 && (
          <ArrowRight className="h-4 w-4 text-fg-muted" strokeWidth={1.75} />
        )}
      </Link>

      {/* Next-up list */}
      <div className="mt-5">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-fg-muted">
            Next up
          </span>
          <Link
            href="/dsa"
            className="text-[11px] font-medium text-fg-variant hover:text-fg"
          >
            All sheets →
          </Link>
        </div>

        {isLoading ? (
          <div className="space-y-1.5">
            {[0, 1, 2].map((i) => (
              <div
                key={i}
                className="h-11 animate-pulse rounded-md border border-outline-subtle bg-surface-container-low"
              />
            ))}
          </div>
        ) : nextUp.length === 0 ? (
          <div className="rounded-md border border-dashed border-outline-subtle p-4 text-center text-[12px] text-fg-muted">
            Enroll in a sheet on the{" "}
            <Link href="/dsa" className="text-secondary hover:underline">
              DSA Tracker
            </Link>{" "}
            to get suggestions.
          </div>
        ) : (
          <div className="space-y-1.5">
            {nextUp.map((q) => (
              <Link
                key={q.question_id}
                href={`/dsa/practice/${q.question_id}`}
                className="group flex items-center gap-3 rounded-md border border-outline-subtle bg-surface-container-low px-3 py-2 [transition:border-color_var(--dur-hover)_var(--ease-out),background-color_var(--dur-hover)_var(--ease-out)] hover:border-outline hover:bg-surface-container-high"
              >
                <PlayCircle
                  className="h-4 w-4 shrink-0 text-fg-muted [transition:color_var(--dur-hover)_var(--ease-out)] group-hover:text-primary"
                  strokeWidth={1.75}
                />
                <span className="flex-1 truncate text-[13px] font-medium text-fg">
                  {q.title}
                </span>
                <DifficultyPill difficulty={q.difficulty} />
                <span className="hidden text-[11px] text-fg-muted sm:inline">
                  {q.sheet_name}
                </span>
              </Link>
            ))}

            <Link
              href="/dsa"
              className={cn(
                buttonVariants({ variant: "ghost", size: "sm" }),
                "mt-1 w-full justify-center",
              )}
            >
              Browse all sheets
              <ArrowRight className="h-3.5 w-3.5" strokeWidth={2} />
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}
