"use client";

import { ChevronRight } from "lucide-react";
import { motion } from "motion/react";
import { useState } from "react";
import { cn } from "@/lib/utils";

export type LessonRow = {
  id: string;
  step_id: string;
  order: number;
  title: string;
  description: string | null;
  total: number;
  solved: number;
};

export type StepRow = {
  id: string;
  order: number;
  title: string;
  description: string | null;
  lessons: LessonRow[];
};

/**
 * Left pane. Steps are collapsible, lessons render as sub-rows. The active
 * lesson gets a shared motion pill (like the sidebar) so navigation feels
 * continuous.
 */
export function StepNavigator({
  sheetName,
  totalSolved,
  totalQuestions,
  steps,
  activeLessonId,
  onSelect,
}: {
  sheetName: string;
  totalSolved: number;
  totalQuestions: number;
  steps: StepRow[];
  activeLessonId: string | null;
  onSelect: (lessonId: string, sheetId?: string) => void;
}) {
  const [expanded, setExpanded] = useState<Set<string>>(() => {
    // Auto-expand the step containing the active lesson
    const s = new Set<string>();
    for (const step of steps) {
      if (step.lessons.some((l) => l.id === activeLessonId)) s.add(step.id);
    }
    // If nothing active yet, expand the first step
    if (s.size === 0 && steps[0]) s.add(steps[0].id);
    return s;
  });

  const overallPct = totalQuestions
    ? Math.round((totalSolved / totalQuestions) * 100)
    : 0;

  return (
    <aside className="flex h-full w-[320px] shrink-0 flex-col border-r border-outline-subtle bg-surface">
      {/* Sheet header */}
      <div className="border-b border-outline-subtle p-5">
        <h2 className="text-[15px] font-semibold text-fg">{sheetName}</h2>
        <div className="mt-3 flex items-baseline gap-2">
          <span className="text-lg font-bold tabular-nums text-fg">
            {totalSolved}
          </span>
          <span className="text-[12px] text-fg-muted">
            / {totalQuestions} solved
          </span>
          <span className="ml-auto text-[11px] font-medium text-fg-variant tabular-nums">
            {overallPct}%
          </span>
        </div>
        <div className="mt-2 h-1 overflow-hidden rounded-full bg-surface-container-low">
          <motion.div
            className="h-full bg-primary"
            initial={{ width: 0 }}
            animate={{ width: `${overallPct}%` }}
            transition={{ duration: 0.5, ease: [0.23, 1, 0.32, 1] }}
          />
        </div>
      </div>

      {/* Step tree */}
      <nav className="flex-1 overflow-y-auto p-3">
        {steps.map((step) => {
          const isOpen = expanded.has(step.id);
          const stepSolved = step.lessons.reduce((a, l) => a + l.solved, 0);
          const stepTotal = step.lessons.reduce((a, l) => a + l.total, 0);
          return (
            <div key={step.id} className="mb-1">
              <button
                type="button"
                onClick={() =>
                  setExpanded((prev) => {
                    const next = new Set(prev);
                    if (next.has(step.id)) next.delete(step.id);
                    else next.add(step.id);
                    return next;
                  })
                }
                className="group flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left [transition:background-color_var(--dur-hover)_var(--ease-out)] hover:bg-surface-container"
              >
                <ChevronRight
                  className={cn(
                    "h-3.5 w-3.5 text-fg-muted [transition:transform_var(--dur-hover)_var(--ease-out)]",
                    isOpen && "rotate-90",
                  )}
                  strokeWidth={2}
                />
                <span className="flex-1 truncate text-[12px] font-medium text-fg">
                  Step {step.order}: {step.title}
                </span>
                <span className="rounded-full bg-surface-container-low px-1.5 py-0.5 text-[10px] font-medium tabular-nums text-fg-muted">
                  {stepSolved}/{stepTotal}
                </span>
              </button>

              {isOpen &&
                step.lessons.map((lesson) => {
                  const active = lesson.id === activeLessonId;
                  return (
                    <button
                      key={lesson.id}
                      type="button"
                      onClick={() => onSelect(lesson.id)}
                      className={cn(
                        "relative ml-4 flex w-[calc(100%-1rem)] items-center gap-2 rounded-md px-3 py-1.5 text-left text-[12.5px]",
                        "[transition:color_var(--dur-hover)_var(--ease-out)]",
                        active
                          ? "text-on-primary-container"
                          : "text-fg-variant hover:text-fg",
                      )}
                    >
                      {active && (
                        <motion.span
                          layoutId="lesson-active-pill"
                          className="absolute inset-0 -z-0 rounded-md bg-primary-container/60 ring-1 ring-inset ring-primary/20"
                          transition={{
                            type: "spring",
                            bounce: 0,
                            duration: 0.28,
                          }}
                        />
                      )}
                      <span className="relative z-10 flex-1 truncate">
                        {lesson.title}
                      </span>
                      <span
                        className={cn(
                          "relative z-10 shrink-0 text-[10px] font-medium tabular-nums",
                          active ? "text-on-primary-container" : "text-fg-muted",
                        )}
                      >
                        {lesson.solved}/{lesson.total}
                      </span>
                    </button>
                  );
                })}
            </div>
          );
        })}
      </nav>
    </aside>
  );
}
