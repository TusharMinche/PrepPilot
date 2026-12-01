"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { format } from "date-fns";
import { ArrowLeft, CheckCircle2, ChevronDown, Loader2, RotateCcw, TrendingUp } from "lucide-react";
import type { InterviewFeedback } from "@/db/schema";
import { Button, buttonVariants } from "@/components/ui/button";
import { TranscriptPanel } from "@/components/interview/transcript-view";
import { cn } from "@/lib/utils";
import { ROUND_META } from "@/lib/rounds";
import type { inferRouterOutputs } from "@trpc/server";
import type { AppRouter } from "@/server/root";
import { api } from "@/trpc/react";

type RouterGet = inferRouterOutputs<AppRouter>["interview"]["get"];

const VERDICT: Record<InterviewFeedback["verdict"], { label: string; cls: string }> = {
  strong_hire: { label: "Strong hire", cls: "bg-success/15 text-success" },
  hire: { label: "Hire", cls: "bg-success/15 text-success" },
  lean_hire: { label: "Lean hire", cls: "bg-warning/15 text-warning" },
  no_hire: { label: "No hire", cls: "bg-danger/15 text-danger" },
};

const RATING: Record<"strong" | "ok" | "weak", string> = {
  strong: "bg-success/15 text-success",
  ok: "bg-warning/15 text-warning",
  weak: "bg-danger/15 text-danger",
};

export function FeedbackView({ id, initialTab }: { id: string; initialTab: Tab }) {
  const { data, isLoading, error } = api.interview.get.useQuery(
    { id },
    {
      // Poll while feedback is being written.
      refetchInterval: (q) =>
        q.state.data?.status === "completed" &&
        (q.state.data.feedbackStatus === "pending" || q.state.data.feedbackStatus == null)
          ? 3000
          : false,
    },
  );
  const utils = api.useUtils();
  const request = api.interview.requestFeedback.useMutation({
    onSuccess: () => utils.interview.get.invalidate({ id }),
  });

  // Ask once when there's no job yet (older interviews), or when a pending
  // job died (e.g. the server restarted mid-way).
  const asked = useRef(false);
  useEffect(() => {
    if (!data || asked.current) return;
    if (data.status === "completed" && (data.feedbackStatus == null || data.feedbackStale)) {
      asked.current = true;
      request.mutate({ id });
    }
  }, [data, id, request]);

  if (isLoading) return <Centered><Loader2 className="h-6 w-6 animate-spin text-fg-muted" /></Centered>;
  if (error || !data) return <Centered><p className="text-fg-variant">Interview not found.</p></Centered>;

  const fileName = `interview-${data.startedAt ? format(new Date(data.startedAt), "yyyy-MM-dd-HHmm") : id.slice(0, 8)}`;
  const title =
    data.config.type === "resume"
      ? `Resume interview · ${data.config.role}`
      : data.config.type === "company"
        ? `${data.config.company} · ${ROUND_META[data.config.round].label}${data.problem ? ` · ${data.problem.title}` : ""}`
        : `DSA · ${data.problem?.title ?? "round"}`;
  const backHref = data.config.type === "company" ? `/practice/company/${data.config.prepId}` : "/dashboard";
  const solution = data.problem ? (
    <Solution problem={data.problem} code={data.code} />
  ) : null;

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <header className="flex items-start gap-3">
        <Link href={backHref} className={buttonVariants({ variant: "ghost", size: "icon" })} aria-label="Back">
          <ArrowLeft className="h-4 w-4" />
        </Link>
        <div>
          <h1 className="text-[28px] font-medium leading-tight tracking-[-0.01em]">{title}</h1>
          <p className="mt-1 text-[13px] text-fg-muted">
            {data.startedAt ? format(new Date(data.startedAt), "d MMM yyyy, h:mm a") : null}
            {data.durationSec ? ` · ${Math.round(data.durationSec / 60)} min` : null}
          </p>
        </div>
      </header>

      {data.status !== "completed" ? (
        <Panel>
          <p className="text-fg-variant">This interview hasn&apos;t finished yet.</p>
          <Link href={`/practice/${id}`} className={buttonVariants({ size: "sm", className: "mt-3" })}>
            Go to interview
          </Link>
        </Panel>
      ) : data.feedbackStatus === "ready" && data.feedback ? (
        <Report
          feedback={data.feedback}
          transcript={data.transcript}
          startedAt={data.startedAt}
          fileName={fileName}
          initialTab={initialTab}
        />
      ) : data.feedbackStatus === "failed" ? (
        <Panel>
          <p className="text-fg-variant">
            Feedback couldn&apos;t be generated (the AI service was busy). Your transcript is safe.
          </p>
          <Button size="sm" className="mt-3" onClick={() => request.mutate({ id })} disabled={request.isPending}>
            <RotateCcw className="h-3.5 w-3.5" /> Try again
          </Button>
        </Panel>
      ) : data.feedbackStatus === "skipped" ? (
        <Panel>
          <p className="text-fg-variant">This interview was too short to score. Try a full one next time.</p>
        </Panel>
      ) : (
        <Panel>
          <div className="flex items-center gap-3">
            <Loader2 className="h-5 w-5 animate-spin text-primary-ink" />
            <div>
              <p className="font-medium">Writing your feedback…</p>
              <p className="text-[13px] text-fg-muted">Usually 20–60 seconds. This page updates by itself.</p>
            </div>
          </div>
        </Panel>
      )}

      {data.status === "completed" ? solution : null}

      {data.feedbackStatus !== "ready" && data.transcript.length > 0 ? (
        <section className="rounded-[14px] border border-outline-subtle bg-surface-container">
          <h2 className="border-b border-outline-subtle px-5 py-3 text-[15px] font-medium">Transcript</h2>
          <TranscriptPanel
            turns={data.transcript}
            startedAt={data.startedAt}
            fileName={fileName}
            className="max-h-[60svh]"
          />
        </section>
      ) : null}
    </div>
  );
}

export type Tab = "questions" | "transcript";

function Report({
  feedback: f,
  transcript,
  startedAt,
  fileName,
  initialTab,
}: {
  feedback: InterviewFeedback;
  transcript: Parameters<typeof TranscriptPanel>[0]["turns"];
  startedAt: Date | null;
  fileName: string;
  initialTab: Tab;
}) {
  const [tab, setTabState] = useState<Tab>(initialTab);
  const tabsRef = useRef<HTMLElement>(null);
  // Keep the tab in the URL so "?tab=transcript" links (Dashboard) land on it.
  function setTab(next: Tab) {
    setTabState(next);
    const url = new URL(window.location.href);
    if (next === "transcript") url.searchParams.set("tab", "transcript");
    else url.searchParams.delete("tab");
    window.history.replaceState(null, "", url);
  }
  useEffect(() => {
    if (initialTab === "transcript") tabsRef.current?.scrollIntoView({ block: "start" });
  }, [initialTab]);
  const verdict = VERDICT[f.verdict];

  return (
    <>
      {/* Score + summary */}
      <section className="grid gap-6 rounded-[14px] border border-outline-subtle bg-surface-container p-6 md:grid-cols-[auto_1fr]">
        <div className="flex flex-col items-center justify-center gap-2">
          <ScoreRing score={f.overallScore} />
          <span className={cn("rounded-full px-2.5 py-0.5 text-[12px] font-medium", verdict.cls)}>
            {verdict.label}
          </span>
        </div>
        <div className="space-y-4">
          <p className="text-[15px] leading-relaxed text-fg">{f.summary}</p>
          <div className="grid gap-3 sm:grid-cols-2">
            {f.criteria.map((c) => (
              <div key={c.name}>
                <div className="flex items-baseline justify-between text-[13px]">
                  <span className="font-medium text-fg">{c.name}</span>
                  <span className="tabular-nums text-fg-variant">{c.score}/10</span>
                </div>
                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-surface-container-high">
                  <div
                    className={cn(
                      "h-full rounded-full",
                      c.score >= 8 ? "bg-success" : c.score >= 6 ? "bg-warning" : "bg-danger",
                    )}
                    style={{ width: `${c.score * 10}%` }}
                  />
                </div>
                <p className="mt-1 text-[12px] text-fg-muted">{c.comment}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Strengths / improvements */}
      <section className="grid gap-4 md:grid-cols-2">
        <List title="What went well" icon={<CheckCircle2 className="h-4 w-4 text-success" />} items={f.strengths} />
        <List title="Work on next" icon={<TrendingUp className="h-4 w-4 text-warning" />} items={f.improvements} />
      </section>

      {/* Question breakdown / transcript */}
      <section ref={tabsRef} className="scroll-mt-4 rounded-[14px] border border-outline-subtle bg-surface-container">
        <div role="tablist" className="flex gap-1 border-b border-outline-subtle px-3 pt-3">
          {(
            [
              ["questions", `Question breakdown (${f.questions.length})`],
              ["transcript", "Full transcript"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              role="tab"
              aria-selected={tab === key}
              onClick={() => setTab(key)}
              className={cn(
                "-mb-px border-b-2 px-3 pb-2.5 text-[13px] font-medium",
                tab === key ? "border-primary text-fg" : "border-transparent text-fg-muted hover:text-fg",
              )}
            >
              {label}
            </button>
          ))}
        </div>
        {tab === "questions" ? (
          <ol className="divide-y divide-outline-subtle">
            {f.questions.map((q, i) => (
              <QuestionCard key={i} n={i + 1} q={q} />
            ))}
          </ol>
        ) : (
          <TranscriptPanel turns={transcript} startedAt={startedAt} fileName={fileName} className="max-h-[70svh]" />
        )}
      </section>
    </>
  );
}

function Solution({
  problem,
  code,
}: {
  problem: NonNullable<RouterGet["problem"]>;
  code: RouterGet["code"];
}) {
  const changed = code && code.source.trim() !== (problem.snippets[code.language] ?? "").trim();
  return (
    <section className="rounded-[14px] border border-outline-subtle bg-surface-container">
      <div className="flex flex-wrap items-center gap-2 border-b border-outline-subtle px-5 py-3">
        <h2 className="text-[15px] font-medium">{problem.kind === "lld" ? "Your design" : "Your solution"}</h2>
        <span className="text-[13px] text-fg-muted">
          {problem.title} · {code?.language ?? "no code"}
          {code?.submittedAt ? " · submitted" : changed ? " · not submitted" : ""}
        </span>
        {problem.kind === "lld" ? (
          problem.source?.url ? (
            <a
              href={problem.source.url}
              target="_blank"
              rel="noreferrer"
              className="ml-auto text-[12px] font-medium text-primary-ink hover:underline"
            >
              Reported on {problem.source.site}
            </a>
          ) : null
        ) : (
          <a
            href={`https://leetcode.com/problems/${problem.slug}/`}
            target="_blank"
            rel="noreferrer"
            className="ml-auto text-[12px] font-medium text-primary-ink hover:underline"
          >
            Open on LeetCode
          </a>
        )}
      </div>
      {changed ? (
        <pre className="max-h-[60svh] overflow-auto px-5 py-4 font-mono text-[13px] leading-relaxed text-fg">
          {code!.source}
        </pre>
      ) : (
        <p className="px-5 py-4 text-[13px] text-fg-muted">No code was written in this round.</p>
      )}
    </section>
  );
}

function QuestionCard({ n, q }: { n: number; q: InterviewFeedback["questions"][number] }) {
  const [open, setOpen] = useState(false);
  return (
    <li className="space-y-2 px-5 py-4">
      <div className="flex items-start gap-3">
        <span className="mt-0.5 text-[12px] font-medium tabular-nums text-fg-muted">Q{n}</span>
        <p className="flex-1 text-[14px] font-medium text-fg">{q.question}</p>
        <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium capitalize", RATING[q.rating])}>
          {q.rating}
        </span>
      </div>
      <div className="space-y-1.5 pl-8 text-[13px]">
        <p className="text-fg-variant">
          <span className="font-medium text-fg">You said: </span>
          {q.answerSummary}
        </p>
        <p className="text-fg-variant">
          <span className="font-medium text-fg">Feedback: </span>
          {q.feedback}
        </p>
        {q.betterAnswer ? (
          <div>
            <button
              type="button"
              onClick={() => setOpen((o) => !o)}
              aria-expanded={open}
              className="flex items-center gap-1 text-[12px] font-medium text-primary-ink hover:underline"
            >
              <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", open && "rotate-180")} />
              {open ? "Hide" : "Show"} a stronger answer
            </button>
            {open ? (
              <p className="mt-1.5 rounded-[8px] bg-surface-container-high px-3 py-2 text-fg">{q.betterAnswer}</p>
            ) : null}
          </div>
        ) : null}
      </div>
    </li>
  );
}

function ScoreRing({ score }: { score: number }) {
  const r = 44;
  const c = 2 * Math.PI * r;
  const color = score >= 80 ? "var(--success)" : score >= 60 ? "var(--warning)" : "var(--danger)";
  return (
    <div className="relative h-28 w-28">
      <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90">
        <circle cx="50" cy="50" r={r} fill="none" stroke="var(--surface-container-high)" strokeWidth="8" />
        <circle
          cx="50"
          cy="50"
          r={r}
          fill="none"
          stroke={color}
          strokeWidth="8"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - score / 100)}
        />
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">
        <div>
          <span className="text-3xl font-medium tabular-nums">{score}</span>
          <span className="block text-[11px] text-fg-muted">/ 100</span>
        </div>
      </div>
    </div>
  );
}

function List({ title, icon, items }: { title: string; icon: React.ReactNode; items: string[] }) {
  return (
    <div className="rounded-[14px] border border-outline-subtle bg-surface-container p-5">
      <h3 className="mb-3 flex items-center gap-2 text-[14px] font-medium">
        {icon}
        {title}
      </h3>
      <ul className="space-y-2 text-[13px] text-fg-variant">
        {items.map((s, i) => (
          <li key={i} className="flex gap-2">
            <span className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-fg-muted" />
            {s}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Panel({ children }: { children: React.ReactNode }) {
  return <section className="rounded-[14px] border border-outline-subtle bg-surface-container p-6">{children}</section>;
}

function Centered({ children }: { children: React.ReactNode }) {
  return <div className="grid min-h-[50svh] place-items-center">{children}</div>;
}
