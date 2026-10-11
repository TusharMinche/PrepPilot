"use client";

import { ArrowUpRight, Info } from "lucide-react";

/**
 * Practice-route right-pane surface — just the LeetCode handoff. The in-app
 * editor / scratchpad / Run button are all gone (see leetcode-sync pivot):
 * users solve on LC, the Inngest sync marks it Solved automatically.
 *
 * For questions NOT on LeetCode (Striver basics, pattern printing) we show
 * a muted callout telling the user to solve locally and tick Solved from
 * the question row.
 *
 * `q`, `lessonId`, `sheetId` are kept in the prop shape so the caller
 * (practice-view.tsx) doesn't need to change, but we no longer touch them.
 */
export function PracticeTerminal({
  leetcodeUrl,
}: {
  q: {
    question_id: string;
    code_snippet: string | null;
    language: string | null;
    stdin: string | null;
  };
  lessonId: string;
  sheetId: string;
  leetcodeUrl?: string | null;
}) {
  if (leetcodeUrl) {
    return (
      <a
        href={leetcodeUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="group block rounded-[14px] border border-primary/40 bg-primary-container/40 p-6 [transition:border-color_var(--dur-hover)_var(--ease-out),background-color_var(--dur-hover)_var(--ease-out),transform_var(--dur-press)_var(--ease-out)] hover:border-primary hover:bg-primary-container/70 active:scale-[0.995]"
      >
        <div className="flex items-start gap-4">
          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-md bg-primary/15 text-primary">
            <ArrowUpRight
              className="h-5 w-5 [transition:transform_var(--dur-hover)_var(--ease-out)] group-hover:-translate-y-0.5 group-hover:translate-x-0.5"
              strokeWidth={2}
            />
          </div>
          <div className="flex-1">
            <div className="text-[16px] font-semibold text-fg">
              Solve on LeetCode
            </div>
            <p className="mt-1 text-[13px] leading-relaxed text-fg-variant">
              Opens the question in a new tab. Submit on LC and your
              Accepted submission syncs back here within 15 minutes —
              auto-marks this question Solved.
            </p>
          </div>
        </div>
      </a>
    );
  }

  return (
    <div className="rounded-[14px] border border-dashed border-outline-subtle bg-surface-container-low/60 p-6">
      <div className="flex items-start gap-4">
        <div className="grid h-10 w-10 shrink-0 place-items-center rounded-md bg-surface-container text-fg-muted">
          <Info className="h-5 w-5" strokeWidth={1.75} />
        </div>
        <div className="flex-1">
          <div className="text-[16px] font-semibold text-fg">
            Not on LeetCode
          </div>
          <p className="mt-1 text-[13px] leading-relaxed text-fg-variant">
            Solve this one locally in your own editor, then tick{" "}
            <strong>Solved</strong> on the question row to record it. Striver
            basics and pattern-printing questions live outside LeetCode.
          </p>
        </div>
      </div>
    </div>
  );
}
