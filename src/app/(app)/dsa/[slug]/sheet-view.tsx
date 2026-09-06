"use client";

import { useEffect, useMemo, useState } from "react";
import { notFound } from "next/navigation";
import { Search, Filter } from "lucide-react";
import { api } from "@/trpc/react";
import { StepNavigator } from "@/components/dsa/step-navigator";
import { QuestionRow } from "@/components/dsa/question-row";
import { cn } from "@/lib/utils";

type Filter = "all" | "todo" | "solved" | "revise";

/**
 * Two-pane sheet view. Left: collapsible step/lesson tree. Right: question
 * list for the selected lesson, with filter chips and search. The route is
 * the sheet slug; lesson selection lives in URL-less local state (we can
 * later promote it to `?lesson=…` if bookmarking becomes valuable).
 */
export function SheetView({ slug }: { slug: string }) {
  const sheetQuery = api.dsa.sheet.getBySlug.useQuery({ slug });
  const [activeLessonId, setActiveLessonId] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [search, setSearch] = useState("");

  // Auto-pick the first lesson of the first step on load
  useEffect(() => {
    if (activeLessonId) return;
    const first = sheetQuery.data?.steps.find((s) => s.lessons.length)
      ?.lessons[0];
    if (first) setActiveLessonId(first.id);
  }, [sheetQuery.data, activeLessonId]);

  if (sheetQuery.isError) return notFound();

  const sheet = sheetQuery.data?.sheet;
  const steps = sheetQuery.data?.steps ?? [];

  const totals = useMemo(() => {
    let solved = 0;
    let total = 0;
    for (const s of steps)
      for (const l of s.lessons) {
        solved += l.solved;
        total += l.total;
      }
    return { solved, total };
  }, [steps]);

  const activeLesson = useMemo(() => {
    for (const s of steps)
      for (const l of s.lessons) if (l.id === activeLessonId) return l;
    return null;
  }, [steps, activeLessonId]);

  const questionsQuery = api.dsa.lesson.questions.useQuery(
    activeLessonId && sheet
      ? { lessonId: activeLessonId, sheetId: sheet.id }
      : { lessonId: "00000000-0000-0000-0000-000000000000", sheetId: "" },
    { enabled: !!activeLessonId && !!sheet },
  );

  const visibleQuestions = useMemo(() => {
    const rows = questionsQuery.data ?? [];
    const s = search.trim().toLowerCase();
    return rows.filter((q) => {
      if (filter === "todo" && q.solved) return false;
      if (filter === "solved" && !q.solved) return false;
      if (filter === "revise" && !q.revise) return false;
      if (s && !q.title.toLowerCase().includes(s)) return false;
      return true;
    });
  }, [questionsQuery.data, filter, search]);

  if (sheetQuery.isLoading || !sheet) {
    return (
      <div className="grid h-[calc(100svh-3.5rem)] place-items-center text-fg-muted">
        Loading sheet…
      </div>
    );
  }

  return (
    <div className="-m-6 flex h-[calc(100svh-3.5rem)]">
      <StepNavigator
        sheetName={sheet.name}
        totalSolved={totals.solved}
        totalQuestions={totals.total}
        steps={steps}
        activeLessonId={activeLessonId}
        onSelect={setActiveLessonId}
      />

      <section className="flex flex-1 flex-col overflow-hidden">
        {/* Lesson header + filters */}
        <div className="border-b border-outline-subtle bg-surface p-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <span className="text-[10px] font-semibold uppercase tracking-[0.06em] text-fg-muted">
                {activeLesson
                  ? `Lesson · ${questionsQuery.data?.length ?? 0} questions`
                  : "Select a lesson"}
              </span>
              <h1 className="mt-1 text-[20px] font-semibold text-fg">
                {activeLesson?.title ?? "—"}
              </h1>
              {activeLesson?.description ? (
                <p className="mt-1 max-w-2xl text-[13px] text-fg-variant">
                  {activeLesson.description}
                </p>
              ) : null}
            </div>
          </div>

          <div className="mt-4 flex items-center gap-3">
            <div className="flex items-center gap-1 rounded-md border border-outline-subtle bg-surface-container-low p-0.5">
              {(["all", "todo", "solved", "revise"] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setFilter(f)}
                  className={cn(
                    "rounded px-2.5 py-1 text-[11.5px] font-medium capitalize [transition:background-color_var(--dur-hover)_var(--ease-out),color_var(--dur-hover)_var(--ease-out)]",
                    filter === f
                      ? "bg-primary-container/60 text-on-primary-container"
                      : "text-fg-variant hover:text-fg",
                  )}
                >
                  {f === "revise" ? "For revision" : f}
                </button>
              ))}
            </div>

            <label className="ml-auto flex w-[280px] items-center gap-2 rounded-md border border-outline-subtle bg-surface-container-low px-3 py-1.5 text-fg-muted focus-within:border-outline">
              <Search className="h-3.5 w-3.5" strokeWidth={1.75} />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search this lesson…"
                className="flex-1 bg-transparent text-[12.5px] text-fg placeholder:text-fg-muted focus:outline-none"
              />
            </label>
          </div>
        </div>

        {/* Question list */}
        <div className="flex-1 overflow-y-auto p-4">
          {questionsQuery.isLoading ? (
            <div className="space-y-2">
              {Array.from({ length: 8 }).map((_, i) => (
                <div
                  key={i}
                  className="h-11 animate-pulse rounded-md border border-outline-subtle bg-surface-container-low"
                />
              ))}
            </div>
          ) : visibleQuestions.length === 0 ? (
            <div className="grid h-64 place-items-center rounded-md border border-dashed border-outline-subtle text-[13px] text-fg-muted">
              No questions match this filter.
            </div>
          ) : (
            <div className="space-y-2">
              {visibleQuestions.map((q) => (
                <QuestionRow
                  key={q.question_id}
                  q={q}
                  lessonId={activeLessonId!}
                  sheetId={sheet.id}
                />
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
