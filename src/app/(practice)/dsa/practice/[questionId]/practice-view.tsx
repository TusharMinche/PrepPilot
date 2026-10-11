"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import type { inferRouterOutputs } from "@trpc/server";
import { ArrowLeft, AlertCircle } from "lucide-react";
import { toast } from "sonner";
import type { AppRouter } from "@/server/root";
import { api } from "@/trpc/react";
import { DifficultyPill } from "@/components/ui/difficulty-pill";
import { ToggleCheck } from "@/components/ui/toggle-check";
import { PracticeTerminal } from "@/components/dsa/practice-terminal";
import { SplitHandle, usePersistedSplit } from "@/components/ui/split-handle";

type Outputs = inferRouterOutputs<AppRouter>;
type Meta = Outputs["dsa"]["question"]["getById"];
type Description = Outputs["dsa"]["question"]["getDescription"];

export function PracticeView({
  meta,
  description,
}: {
  meta: Meta;
  description: Description;
}) {
  // Solved / Revise mirror the tracker's toggles. Local optimistic state so the
  // top-bar checks feel instant; revert to the prior value on error.
  const [solved, setSolved] = useState(meta.solved);
  const [revise, setRevise] = useState(meta.revise);

  const solveMut = api.dsa.question.setSolved.useMutation({
    onError: (e, vars) => {
      setSolved(!vars.solved);
      toast.error(e.message);
    },
  });
  const reviseMut = api.dsa.question.setRevise.useMutation({
    onError: (e, vars) => {
      setRevise(!vars.revise);
      toast.error(e.message);
    },
  });

  // Draggable divider between statement and terminal, remembered per user.
  const colsRef = useRef<HTMLDivElement>(null);
  const colSplit = usePersistedSplit("preppilot:practice:cols", 55, { min: 30, max: 75 });

  const backHref = meta.sheetSlug ? `/dsa/${meta.sheetSlug}` : "/dsa";

  // Platform chips — TUF intentionally excluded (paywalled).
  const platforms = [
    { url: description.leetcodeUrl, label: "LC", title: "LeetCode" },
    { url: description.gfgUrl, label: "GfG", title: "GeeksforGeeks" },
    { url: description.codingNinjasUrl, label: "CN", title: "Coding Ninjas" },
  ].filter((p) => p.url);

  return (
    <div className="flex h-full flex-col">
      {/* ── Top bar (48px) ─────────────────────────────────── */}
      <header className="flex h-12 shrink-0 items-center gap-3 border-b border-outline-subtle bg-surface px-3">
        <Link
          href={backHref}
          className="flex items-center gap-1.5 rounded-md px-2 py-1 text-[13px] font-medium text-fg-variant [transition:color_var(--dur-hover)_var(--ease-out),background-color_var(--dur-hover)_var(--ease-out)] hover:bg-surface-container hover:text-fg active:scale-[0.97]"
        >
          <ArrowLeft className="h-4 w-4" strokeWidth={2} />
          Back
        </Link>

        <div className="h-5 w-px bg-outline-subtle" />

        <span className="truncate text-[15px] font-semibold text-fg">
          {meta.title}
        </span>
        <DifficultyPill difficulty={meta.difficulty} />

        <div className="ml-auto flex items-center gap-3">
          <div className="flex items-center gap-1.5 text-[12px] text-fg-muted">
            <ToggleCheck
              intent="solved"
              checked={solved}
              label={`Mark ${meta.title} as solved`}
              onChange={(next) => {
                setSolved(next);
                solveMut.mutate({ questionId: meta.questionId, solved: next });
              }}
            />
            <span className="hidden sm:inline">Solved</span>
          </div>
          <div className="flex items-center gap-1.5 text-[12px] text-fg-muted">
            <ToggleCheck
              intent="revise"
              checked={revise}
              label={`Toggle revise flag on ${meta.title}`}
              onChange={(next) => {
                setRevise(next);
                reviseMut.mutate({ questionId: meta.questionId, revise: next });
              }}
            />
            <span className="hidden sm:inline">Revise</span>
          </div>
        </div>
      </header>

      {/* ── Two panes (independent scroll, page never scrolls) ─ */}
      <div ref={colsRef} className="flex min-h-0 flex-1">
        {/* Left — problem statement (resizable, default 55%) */}
        <section
          className="min-h-0 shrink-0 overflow-y-auto bg-surface px-6 py-5"
          style={{ width: `${colSplit.value}%` }}
        >
          {description.hasDescription ? (
            <div
              className="prose"
              // Content is sanitized at import time (src/scripts/sanitize.ts),
              // never at runtime — the DB column holds an allowlisted subset.
              dangerouslySetInnerHTML={{ __html: description.html ?? "" }}
            />
          ) : (
            <EmptyState title={meta.title} slug={meta.slug} />
          )}

          {platforms.length > 0 && (
            <div className="mt-6 flex items-center gap-2 border-t border-outline-subtle pt-4">
              <span className="text-[10px] font-semibold uppercase tracking-[0.06em] text-fg-muted">
                Also on
              </span>
              {platforms.map((p) => (
                <a
                  key={p.label}
                  href={p.url!}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={p.title}
                  className="grid h-6 min-w-8 place-items-center rounded border border-outline-subtle bg-surface-container px-1.5 font-mono text-[10px] font-semibold text-fg-variant [transition:color_var(--dur-hover)_var(--ease-out),background-color_var(--dur-hover)_var(--ease-out)] hover:bg-surface-container-high hover:text-fg"
                >
                  {p.label}
                </a>
              ))}
            </div>
          )}
        </section>

        {/* Divider — drag to resize, double-click to reset */}
        <SplitHandle
          direction="horizontal"
          containerRef={colsRef}
          split={colSplit}
          label="Resize problem and terminal panes"
        />

        {/* Right — practice terminal (takes the rest) */}
        <section className="min-h-0 min-w-0 flex-1 overflow-y-auto bg-surface-container-low px-4 py-4">
          <PracticeTerminal
            q={{
              question_id: meta.questionId,
              code_snippet: meta.codeSnippet,
              language: meta.language,
              stdin: meta.stdin,
            }}
            lessonId={meta.lessonId ?? ""}
            sheetId={meta.sheetId ?? ""}
            leetcodeUrl={description.leetcodeUrl}
          />
        </section>
      </div>
    </div>
  );
}

/** Shown when no description has been imported for this question yet. */
function EmptyState({ title, slug }: { title: string; slug: string }) {
  return (
    <div>
      <h1 className="mb-4 text-[18px] font-semibold text-fg">{title}</h1>
      <div className="flex gap-3 rounded-lg border border-outline-subtle bg-surface-container-low p-4">
        <AlertCircle
          className="mt-0.5 h-5 w-5 shrink-0 text-fg-muted"
          strokeWidth={2}
        />
        <div className="space-y-2 text-[13px] leading-relaxed text-fg-variant">
          <p className="font-medium text-fg">
            No description imported for this question yet.
          </p>
          <p>
            Add an entry for{" "}
            <code className="rounded bg-surface-container px-1 py-0.5 font-mono text-[12px]">
              {slug}
            </code>{" "}
            to{" "}
            <code className="rounded bg-surface-container px-1 py-0.5 font-mono text-[12px]">
              src/scripts/data/descriptions.json
            </code>
            , then run:
          </p>
          <pre className="overflow-x-auto rounded-md border border-outline-subtle bg-surface-container-lowest px-3 py-2 font-mono text-[12px] text-fg">
            {`pnpm db:import-descriptions --only ${slug}`}
          </pre>
        </div>
      </div>
    </div>
  );
}
