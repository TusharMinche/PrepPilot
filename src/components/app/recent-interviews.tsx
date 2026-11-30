"use client";

import Link from "next/link";
import { format } from "date-fns";
import { useState } from "react";
import { Building2, Code2, FileText, MessageSquareText } from "lucide-react";
import type { InterviewConfig } from "@/db/schema";
import { buttonVariants } from "@/components/ui/button";
import { DifficultyPill } from "@/components/ui/difficulty-pill";
import { cn } from "@/lib/utils";
import { ROUND_META } from "@/lib/rounds";
import { api } from "@/trpc/react";

const TYPE_ICON = { company: Building2, resume: FileText, dsa: Code2 } as const;

const STATUS_STYLE: Record<string, string> = {
  scheduled: "bg-primary/12 text-on-primary-container",
  in_progress: "bg-warning/15 text-warning",
  completed: "bg-success/15 text-success",
  cancelled: "bg-surface-container-high text-fg-muted",
};

function title(config: InterviewConfig): string {
  switch (config.type) {
    case "company":
      return `${config.company} · ${ROUND_META[config.round].label}`;
    case "resume":
      return `Resume · ${config.role}`;
    case "dsa":
      return "DSA round";
  }
}

export function RecentInterviews() {
  const [limit, setLimit] = useState(10);
  const { data, isLoading } = api.interview.recent.useQuery({ limit }, { placeholderData: (prev) => prev });

  return (
    <section className="rounded-[14px] border border-outline-subtle bg-surface-container">
      <header className="border-b border-outline-subtle px-5 py-4">
        <h2 className="text-[15px] font-semibold">Recent interviews</h2>
      </header>

      {isLoading ? (
        <div className="space-y-2 p-5">
          {Array.from({ length: 3 }, (_, i) => (
            <div key={i} className="h-10 animate-pulse rounded-md bg-surface-container-high" />
          ))}
        </div>
      ) : !data?.length ? (
        <div className="flex flex-col items-center gap-3 px-5 py-12 text-center">
          <p className="text-[14px] text-fg-variant">You haven&apos;t started any interviews yet.</p>
          <Link href="/practice" className={buttonVariants({ size: "sm" })}>
            Set up your first interview
          </Link>
        </div>
      ) : (
        <ul className="divide-y divide-outline-subtle">
          {data.map((row) => {
            const Icon = TYPE_ICON[row.type];
            return (
              <li key={row.id} className="relative flex items-center gap-4 px-5 py-3 hover:bg-surface-container-high/50">
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-md bg-surface-container-high text-fg-variant">
                  <Icon className="h-4 w-4" strokeWidth={1.75} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[14px] font-medium text-fg">
                    {row.status === "completed" || row.config.type === "resume" || row.config.type === "company" ? (
                      <Link
                        href={row.status === "completed" ? `/practice/${row.id}/feedback` : `/practice/${row.id}`}
                        className="after:absolute after:inset-0"
                      >
                        {title(row.config)}
                      </Link>
                    ) : (
                      title(row.config)
                    )}
                  </p>
                  <p className="text-[12px] text-fg-muted">
                    {format(row.createdAt, "d MMM yyyy, h:mm a")}
                  </p>
                </div>
                {row.config.type === "dsa" ? (
                  <DifficultyPill difficulty={row.config.difficulty} />
                ) : null}
                <span className="w-14 text-right text-[13px] tabular-nums text-fg-variant">
                  {row.score == null ? "—" : `${row.score}/100`}
                </span>
                <span
                  className={cn(
                    "rounded-full px-2 py-0.5 text-[11px] font-medium capitalize",
                    STATUS_STYLE[row.status],
                  )}
                >
                  {row.status.replace("_", " ")}
                </span>
                {row.status === "completed" ? (
                  <Link
                    href={`/practice/${row.id}/feedback?tab=transcript`}
                    className={buttonVariants({ variant: "ghost", size: "icon", className: "relative z-10" })}
                    aria-label="Open transcript"
                    title="Open transcript"
                  >
                    <MessageSquareText className="h-4 w-4" />
                  </Link>
                ) : (
                  <span className="w-9" />
                )}
              </li>
            );
          })}
        </ul>
      )}
      {data && data.length === limit ? (
        <div className="border-t border-outline-subtle px-5 py-3 text-center">
          <button
            type="button"
            onClick={() => setLimit((l) => l + 20)}
            className="text-[13px] font-medium text-primary hover:underline"
          >
            Show older interviews
          </button>
        </div>
      ) : null}
    </section>
  );
}
