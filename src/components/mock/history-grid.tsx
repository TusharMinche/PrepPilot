"use client";

import Link from "next/link";
import { formatDistanceToNowStrict } from "date-fns";
import { ArrowRight, Clock3, Sparkles } from "lucide-react";
import type { inferRouterOutputs } from "@trpc/server";
import type { AppRouter } from "@/server/root";
import { cn } from "@/lib/utils";
import { durationLabel, mockTitle, scoreTone } from "@/lib/mock-format";
import { CompanyLogo } from "./company-logo";

type Row = inferRouterOutputs<AppRouter>["mock"]["history"][number];

/**
 * Grid of past mocks — shared by the lobby's "Past mocks" section and
 * /mock/history. Completed mocks link to their report; an in-progress one
 * links back into the live room.
 */
export function HistoryGrid({ rows }: { rows: Row[] }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {rows.map((r) => {
        const live = r.status === "in_progress";
        const href = live ? `/mock/${r.id}` : `/mock/${r.id}/feedback`;
        return (
          <Link
            key={r.id}
            href={href}
            className={cn(
              "group border-outline-subtle bg-surface-container flex flex-col gap-3 rounded-[14px] border p-4",
              "[transition:border-color_var(--dur-hover)_var(--ease-out),background-color_var(--dur-hover)_var(--ease-out),transform_var(--dur-press)_var(--ease-out)]",
              "hover:border-outline hover:bg-surface-container-high active:scale-[0.99]",
            )}
          >
            <div className="flex items-start gap-3">
              {r.mode === "company" && r.company_name ? (
                <CompanyLogo
                  name={r.company_name}
                  logoUrl={r.company_logo}
                  className="h-8 w-8"
                />
              ) : (
                <span className="bg-secondary-container text-on-secondary-container grid h-8 w-8 shrink-0 place-items-center rounded-md">
                  <Sparkles className="h-4 w-4" strokeWidth={1.75} />
                </span>
              )}
              <div className="min-w-0 flex-1">
                <div className="text-fg truncate text-[14px] font-medium">
                  {mockTitle({
                    mode: r.mode,
                    companyName: r.company_name,
                    role: r.role,
                    topic: r.topic,
                  })}
                </div>
                <div className="text-fg-muted truncate text-[12px]">
                  {r.question_title ?? "—"}
                </div>
              </div>
              <div
                className={cn(
                  "font-mono text-[20px] leading-none font-semibold tabular-nums",
                  scoreTone(r.overall_score),
                )}
              >
                {live ? "" : (r.overall_score ?? "—")}
              </div>
            </div>

            <div className="text-fg-muted mt-auto flex items-center gap-3 text-[12px]">
              <span>
                {formatDistanceToNowStrict(r.created_at, { addSuffix: true })}
              </span>
              <span className="flex items-center gap-1">
                <Clock3 className="h-3.5 w-3.5" strokeWidth={1.75} />
                {live ? "In progress" : durationLabel(r.started_at, r.ended_at)}
              </span>
              <span
                className={cn(
                  "ml-auto flex items-center gap-1 font-medium [transition:color_var(--dur-hover)_var(--ease-out)]",
                  live ? "text-primary" : "text-fg-variant group-hover:text-fg",
                )}
              >
                {live ? "Resume" : "View feedback"}
                <ArrowRight
                  className="h-3.5 w-3.5 [transition:transform_var(--dur-hover)_var(--ease-out)] group-hover:translate-x-0.5"
                  strokeWidth={2}
                />
              </span>
            </div>
          </Link>
        );
      })}
    </div>
  );
}
