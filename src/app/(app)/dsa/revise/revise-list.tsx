"use client";

import Link from "next/link";
import { formatDistanceToNowStrict } from "date-fns";
import { ExternalLink, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/trpc/react";
import { DifficultyPill } from "@/components/ui/difficulty-pill";
import { ToggleCheck } from "@/components/ui/toggle-check";
import { StaggerReveal } from "@/components/marketing/reveal";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/*
 * Today's revision queue — up to 10 items, oldest signal first.
 * Each row carries the reason it surfaced so the user knows *why* they're
 * seeing it ("solved 7 days ago" vs "you flagged this for revision").
 */
const RULE_LABELS: Record<
  "flag" | "week" | "month",
  { label: string; tone: string }
> = {
  flag: {
    label: "You flagged for revision",
    tone: "text-warning border-warning/40 bg-warning/10",
  },
  week: {
    label: "Solved ~1 week ago",
    tone:
      "text-difficulty-easy border-difficulty-easy/40 bg-difficulty-easy-bg",
  },
  month: {
    label: "Solved ~1 month ago",
    tone: "text-primary border-primary/40 bg-primary-container/40",
  },
};

export function ReviseList() {
  const { data, isLoading } = api.dsa.revision.getToday.useQuery();
  const utils = api.useUtils();

  const invalidateAll = () => {
    utils.dsa.revision.getToday.invalidate();
    utils.dsa.revision.getCount.invalidate();
    utils.dsa.sheet.listAll.invalidate();
  };

  const setSolved = api.dsa.question.setSolved.useMutation({
    onError: (e) => toast.error(e.message),
    onSettled: invalidateAll,
  });
  const setRevise = api.dsa.question.setRevise.useMutation({
    onError: (e) => toast.error(e.message),
    onSettled: invalidateAll,
  });

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <header>
        <h1 className="text-3xl font-bold">Revision due today</h1>
        <p className="mt-1 text-[14px] text-fg-variant">
          {isLoading
            ? "Loading your queue…"
            : data && data.length > 0
              ? `${data.length} question${data.length === 1 ? "" : "s"} to revisit. Oldest first.`
              : "Nothing due today. Nice."}
        </p>
      </header>

      {isLoading ? (
        <div className="space-y-2">
          {[0, 1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-16 animate-pulse rounded-md border border-outline-subtle bg-surface-container-low"
            />
          ))}
        </div>
      ) : !data || data.length === 0 ? (
        <div className="rounded-[14px] border border-outline-subtle bg-surface-container p-8 text-center">
          <div className="mx-auto grid h-10 w-10 place-items-center rounded-full bg-primary/15 text-primary">
            <Sparkles className="h-4 w-4" strokeWidth={1.75} />
          </div>
          <h2 className="mt-4 text-[16px] font-semibold text-fg">
            Nothing due today
          </h2>
          <p className="mx-auto mt-2 max-w-md text-[13px] text-fg-variant">
            Solve new questions or flag any that felt shaky. Revisions surface
            automatically 7 and 30 days after you solve, plus 7 days after
            any Revise flag.
          </p>
          <Link
            href="/dsa"
            className={cn(buttonVariants({ variant: "primary", size: "sm" }), "mt-5")}
          >
            Open DSA Tracker
          </Link>
        </div>
      ) : (
        <StaggerReveal className="space-y-2" childDelay={0.04} startDelay={0.05}>
          {data.map((q) => {
            const rule = RULE_LABELS[q.rule];
            const ago = formatDistanceToNowStrict(new Date(q.signal_at), {
              addSuffix: true,
            });
            return (
              <div
                key={q.question_id}
                className="flex items-center gap-3 rounded-md border border-outline-subtle bg-surface-container-low px-3 py-3 [transition:border-color_var(--dur-hover)_var(--ease-out),background-color_var(--dur-hover)_var(--ease-out)] hover:border-outline hover:bg-surface-container"
              >
                <ToggleCheck
                  intent="solved"
                  checked={q.solved}
                  label={`Mark ${q.title} solved`}
                  onChange={(next) =>
                    setSolved.mutate({ questionId: q.question_id, solved: next })
                  }
                />

                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <Link
                      href={`/dsa/practice/${q.question_id}`}
                      className="truncate text-[14px] font-medium text-fg hover:text-primary [transition:color_var(--dur-hover)_var(--ease-out)]"
                    >
                      {q.title}
                    </Link>
                    <DifficultyPill difficulty={q.difficulty} />
                  </div>
                  <div className="mt-1 flex items-center gap-2">
                    <span
                      className={cn(
                        "inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-medium tracking-wide",
                        rule.tone,
                      )}
                    >
                      {rule.label}
                    </span>
                    <span className="text-[11px] text-fg-muted">· {ago}</span>
                  </div>
                </div>

                <div className="flex items-center gap-1">
                  {q.leetcode_url ? (
                    <a
                      href={q.leetcode_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      title="LeetCode"
                      className="grid h-6 w-8 place-items-center rounded border border-outline-subtle bg-surface-container font-mono text-[10px] font-semibold text-fg-variant hover:bg-surface-container-high hover:text-fg"
                    >
                      LC
                    </a>
                  ) : null}
                  {q.gfg_url ? (
                    <a
                      href={q.gfg_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      title="GeeksforGeeks"
                      className="grid h-6 w-8 place-items-center rounded border border-outline-subtle bg-surface-container font-mono text-[10px] font-semibold text-fg-variant hover:bg-surface-container-high hover:text-fg"
                    >
                      GfG
                    </a>
                  ) : null}
                </div>

                <ToggleCheck
                  intent="revise"
                  checked={q.revise}
                  label={`Toggle revise flag on ${q.title}`}
                  onChange={(next) =>
                    setRevise.mutate({ questionId: q.question_id, revise: next })
                  }
                />

                <Link
                  href={`/dsa/practice/${q.question_id}`}
                  className={cn(
                    buttonVariants({ variant: "secondary", size: "sm" }),
                    "shrink-0",
                  )}
                >
                  Practice
                  <ExternalLink className="h-3 w-3" strokeWidth={2} />
                </Link>
              </div>
            );
          })}
        </StaggerReveal>
      )}
    </div>
  );
}
