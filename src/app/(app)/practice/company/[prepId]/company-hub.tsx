"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { format, formatDistanceToNow } from "date-fns";
import { ArrowLeft, ExternalLink, FileText, Loader2, Play, RefreshCw, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import type { CompanyResearchData, SourcedQuestion } from "@/db/schema";
import { Button, buttonVariants } from "@/components/ui/button";
import { DifficultyPill } from "@/components/ui/difficulty-pill";
import { ROUND_META, type RoundKind } from "@/lib/rounds";
import { companyRounds, type Readiness } from "@/lib/readiness";
import { cn } from "@/lib/utils";
import type { inferRouterOutputs } from "@trpc/server";
import type { AppRouter } from "@/server/root";
import { api } from "@/trpc/react";

type Prep = inferRouterOutputs<AppRouter>["prep"]["get"];
type Attempt = Prep["interviews"][number];

export function CompanyHub({ id }: { id: string }) {
  const { data, isLoading, error } = api.prep.get.useQuery(
    { id },
    // Poll while research runs, or while a finished round's feedback is being written.
    {
      refetchInterval: (q) =>
        q.state.data?.research.status === "pending" ||
        q.state.data?.interviews.some((i) => i.status === "completed" && i.feedbackStatus === "pending")
          ? 4000
          : false,
    },
  );
  const utils = api.useUtils();
  const refresh = api.prep.refresh.useMutation({
    onSuccess: ({ started }) => {
      if (!started) toast.message("Research is already up to date.");
      void utils.prep.get.invalidate({ id });
    },
    onError: (e) => toast.error(e.message),
  });

  if (isLoading) {
    return (
      <div className="grid min-h-[50svh] place-items-center">
        <Loader2 className="h-6 w-6 animate-spin text-fg-muted" />
      </div>
    );
  }
  if (error || !data) {
    return <p className="py-20 text-center text-fg-variant">Company not found.</p>;
  }

  const r = data.research;
  const researching = r.status === "pending";

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <header className="flex flex-wrap items-start gap-3">
        <Link href="/practice" className={buttonVariants({ variant: "ghost", size: "icon" })} aria-label="Back to Practice">
          <ArrowLeft className="h-4 w-4" />
        </Link>
        <div className="min-w-0 flex-1">
          <h1 className="text-[32px] font-medium leading-tight tracking-[-0.01em]">{data.company}</h1>
          <p className="mt-1 flex flex-wrap items-center gap-x-2 text-[13px] text-fg-muted">
            <span>
              {data.role} · {data.experience}
            </span>
            {data.resumeFileName ? (
              <span className="inline-flex items-center gap-1">
                · <FileText className="h-3 w-3" /> {data.resumeFileName}
              </span>
            ) : (
              <span>· no resume</span>
            )}
          </p>
        </div>
        {r.data ? (
          <div className="flex items-center gap-2 text-[12px] text-fg-muted">
            {researching ? (
              <span className="inline-flex items-center gap-1.5">
                <Loader2 className="h-3.5 w-3.5 animate-spin" /> Updating research…
              </span>
            ) : r.researchedAt ? (
              <span>Researched {formatDistanceToNow(new Date(r.researchedAt), { addSuffix: true })}</span>
            ) : null}
            <Button
              variant="ghost"
              size="icon"
              aria-label="Refresh research"
              title="Refresh research"
              disabled={researching || refresh.isPending}
              onClick={() => refresh.mutate({ id })}
            >
              <RefreshCw className="h-4 w-4" />
            </Button>
          </div>
        ) : null}
      </header>

      {!r.data ? (
        <Panel>
          {r.status === "failed" ? (
            <>
              <p className="text-fg-variant">{r.error ?? "Research failed."}</p>
              <Button size="sm" className="mt-3" onClick={() => refresh.mutate({ id })} disabled={refresh.isPending}>
                <RotateCcw className="h-3.5 w-3.5" /> Try again
              </Button>
            </>
          ) : (
            <div className="flex items-center gap-3">
              <Loader2 className="h-5 w-5 animate-spin text-primary-ink" />
              <div>
                <p className="font-medium">Researching {data.company}…</p>
                <p className="text-[13px] text-fg-muted">
                  Reading recent interview experiences and {data.company}&apos;s most-asked LeetCode problems.
                  Usually about a minute. This page updates by itself.
                </p>
              </div>
            </div>
          )}
        </Panel>
      ) : (
        <>
          {r.status === "failed" ? (
            <p className="rounded-[8px] bg-warning/10 px-3 py-2 text-[13px] text-warning">
              Couldn&apos;t refresh the research ({r.error ?? "unknown error"}). Showing the last results.
            </p>
          ) : null}
          <p className="text-[15px] leading-relaxed text-fg-variant">{r.data.overview}</p>
          {data.readiness ? <ReadinessPanel prepId={id} readiness={data.readiness} /> : null}
          <Rounds prepId={id} research={r.data} attempts={data.interviews} />
          <ResearchDetails research={r.data} />
        </>
      )}
    </div>
  );
}

// ── Readiness ───────────────────────────────────────────────────

function ReadinessPanel({ prepId, readiness: r }: { prepId: string; readiness: Readiness }) {
  const router = useRouter();
  const start = api.prep.startRound.useMutation({
    onSuccess: ({ id }) => router.push(`/practice/${id}`),
    onError: (e) => toast.error(e.message),
  });

  return (
    <section
      aria-label="Readiness"
      className="grid gap-8 rounded-[14px] border border-outline-subtle bg-surface-container p-6 lg:grid-cols-[auto_minmax(0,1fr)_minmax(0,1fr)]"
    >
      <div className="min-w-[160px]">
        <p className="text-[13px] text-fg-variant">Readiness</p>
        <p className="mt-2 flex items-baseline gap-1">
          <span className="text-[48px] font-medium leading-none tabular-nums text-primary-ink">{r.score}</span>
          <span className="text-[15px] text-fg-muted">%</span>
        </p>
        <p className="mt-2 text-[14px] text-fg">{r.band}</p>
        <p className="mt-1 text-[12px] text-fg-muted">
          {r.taken} of {r.total} rounds scored
        </p>
      </div>

      <dl className="grid content-start gap-y-2 text-[13px]">
        {r.rounds.map((x) => (
          <div key={x.kind} className="flex items-baseline justify-between gap-4 border-b border-outline-subtle pb-2 last:border-0">
            <dt className="text-fg-variant">{ROUND_META[x.kind].label}</dt>
            <dd
              className={cn(
                "font-mono tabular-nums",
                x.score == null
                  ? "text-fg-muted"
                  : x.score >= 70
                    ? "text-success"
                    : x.score >= 55
                      ? "text-warning"
                      : "text-danger",
              )}
            >
              {x.score != null ? x.score : x.attempted ? "no score" : "not taken"}
            </dd>
          </div>
        ))}
      </dl>

      <div className="grid content-start gap-4">
        {r.weakest ? (
          <div>
            <p className="text-[13px] text-fg-variant">Weakest area</p>
            <p className="mt-1 text-[15px] text-fg">
              {r.weakest.criterion} <span className="font-mono text-fg-muted">{r.weakest.score}/10</span>
            </p>
            <p className="text-[12px] text-fg-muted">in {ROUND_META[r.weakest.round].label}</p>
          </div>
        ) : null}
        {r.next ? (
          <div>
            <p className="text-[13px] text-fg-variant">Practise next</p>
            <p className="mt-1 text-[15px] text-fg">
              {ROUND_META[r.next.kind].label}
              <span className="text-fg-muted">
                {r.next.reason === "not-taken"
                  ? ", not taken yet"
                  : r.next.reason === "no-score"
                    ? ", last attempt was too short to score"
                    : ", your lowest score"}
              </span>
            </p>
            <Button
              size="sm"
              className="mt-3"
              disabled={start.isPending}
              onClick={() => start.mutate({ id: prepId, round: r.next!.kind })}
            >
              {start.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" strokeWidth={1.5} />}
              Start {ROUND_META[r.next.kind].short}
            </Button>
          </div>
        ) : (
          <p className="text-[14px] text-fg-variant">Every round is at 70 or above. Retake any round to keep it fresh.</p>
        )}
      </div>
    </section>
  );
}

// ── Rounds ──────────────────────────────────────────────────────

function Rounds({
  prepId,
  research,
  attempts,
}: {
  prepId: string;
  research: CompanyResearchData;
  attempts: Attempt[];
}) {
  // Rounds the company has, plus the voice rounds every loop includes in some form.
  const kinds = companyRounds(
    research.rounds.map((r) => r.kind),
    !!research.dsa,
  );

  return (
    <section className="space-y-3">
      <h2 className="text-[17px] font-medium">Rounds</h2>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {kinds.map((k) => (
          <RoundCard
            key={k}
            prepId={prepId}
            kind={k}
            rounds={research.rounds.filter((r) => r.kind === k)}
            attempts={attempts.filter((a) => a.round === k)}
          />
        ))}
      </div>
    </section>
  );
}

function RoundCard({
  prepId,
  kind,
  rounds,
  attempts,
}: {
  prepId: string;
  kind: RoundKind;
  rounds: CompanyResearchData["rounds"];
  attempts: Attempt[];
}) {
  const meta = ROUND_META[kind];
  const router = useRouter();
  const start = api.prep.startRound.useMutation({
    onSuccess: ({ id }) => router.push(`/practice/${id}`),
    onError: (e) => toast.error(e.message),
  });

  const open = attempts.find((a) => a.status === "scheduled" || a.status === "in_progress");
  const done = attempts.filter((a) => a.status === "completed");
  const last = done[0];
  const best = done.reduce<number | null>((m, a) => (a.score != null && (m == null || a.score > m) ? a.score : m), null);
  const names = [...new Set(rounds.map((r) => r.name))];
  const focus = [...new Set(rounds.flatMap((r) => r.focus))].slice(0, 4);

  return (
    <div className="flex flex-col rounded-[14px] border border-outline-subtle bg-surface-container p-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-[15px] font-medium text-fg">{meta.label}</p>
          <p className="text-[12px] text-fg-muted">{names.length ? names.join(" · ") : meta.blurb}</p>
        </div>
        {!meta.live ? (
          <span className="shrink-0 text-[12px] text-fg-muted">
            Soon
          </span>
        ) : last?.score != null ? (
          <ScorePill score={last.score} />
        ) : null}
      </div>

      {rounds[0]?.description ? (
        <p className="mt-2 line-clamp-3 text-[13px] text-fg-variant" title={rounds[0].description}>
          {rounds[0].description}
        </p>
      ) : null}
      {focus.length ? (
        <div className="mt-2 flex flex-wrap gap-1">
          {focus.map((f) => (
            <span key={f} className="rounded-full border border-outline-subtle px-2 py-0.5 text-[11px] text-fg-variant">
              {f}
            </span>
          ))}
        </div>
      ) : null}

      <div className="mt-auto pt-4">
        {done.length ? (
          <ul className="mb-3 space-y-1 text-[12px]">
            {done.slice(0, 3).map((a) => (
              <li key={a.id}>
                <Link
                  href={`/practice/${a.id}/feedback`}
                  className="flex items-center justify-between rounded-[6px] px-1.5 py-1 text-fg-variant hover:bg-surface-container-high hover:text-fg"
                >
                  <span>{format(new Date(a.createdAt), "d MMM, h:mm a")}</span>
                  <span className="tabular-nums">
                    {a.score != null ? `${a.score}/100` : a.feedbackStatus === "pending" ? "scoring…" : "report"}
                  </span>
                </Link>
              </li>
            ))}
            {done.length > 1 && best != null ? (
              <li className="px-1.5 text-fg-muted">
                Best {best}/100 over {done.length} attempts
              </li>
            ) : null}
          </ul>
        ) : null}

        {!meta.live ? (
          <p className="text-[12px] text-fg-muted">The {meta.short} room is coming next.</p>
        ) : (
          <Button
            size="sm"
            variant={open ? "primary" : "secondary"}
            className="w-full"
            disabled={start.isPending}
            onClick={() => start.mutate({ id: prepId, round: kind })}
          >
            {start.isPending ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : open ? (
              <Play className="h-3.5 w-3.5" />
            ) : done.length ? (
              <RotateCcw className="h-3.5 w-3.5" />
            ) : (
              <Play className="h-3.5 w-3.5" />
            )}
            {open ? "Continue" : done.length ? (last?.score != null && last.score < 60 ? "Try again" : "Retake") : "Start"}
          </Button>
        )}
      </div>
    </div>
  );
}

function ScorePill({ score }: { score: number }) {
  return (
    <span
      className={cn(
        "shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium tabular-nums",
        score >= 80 ? "bg-success/15 text-success" : score >= 60 ? "bg-warning/15 text-warning" : "bg-danger/15 text-danger",
      )}
    >
      {score}/100
    </span>
  );
}

// ── What they ask ───────────────────────────────────────────────

type Tab = "dsa" | "design" | "technical" | "behavioral" | "sources";

function ResearchDetails({ research: r }: { research: CompanyResearchData }) {
  const tabs = (
    [
      ["dsa", "DSA", r.dsa ? r.dsa.problems.length : 0],
      ["design", "Design", r.lldQuestions.length + r.hldQuestions.length],
      ["technical", "Technical", r.technicalQuestions.length + r.fundamentals.length],
      ["behavioral", "Behavioural", r.behavioral.questions.length],
      ["sources", "Sources", r.sources.length],
    ] as const
  ).filter(([, , n]) => n > 0);
  const [tab, setTab] = useState<Tab>(tabs[0]?.[0] ?? "sources");

  return (
    <section className="rounded-[14px] border border-outline-subtle bg-surface-container">
      <div className="border-b border-outline-subtle px-5 pt-4">
        <h2 className="text-[17px] font-medium">What they ask</h2>
        <div role="tablist" className="mt-2 flex gap-1 overflow-x-auto">
          {tabs.map(([key, label]) => (
            <button
              key={key}
              role="tab"
              aria-selected={tab === key}
              onClick={() => setTab(key)}
              className={cn(
                "-mb-px shrink-0 border-b-2 px-3 pb-2.5 text-[13px] font-medium",
                tab === key ? "border-primary text-fg" : "border-transparent text-fg-muted hover:text-fg",
              )}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className="p-5">
        {tab === "dsa" && r.dsa ? (
          <DsaTab dsa={r.dsa} />
        ) : tab === "design" ? (
          <div className="space-y-6">
            {r.lldQuestions.length ? (
              <DesignSection
                title="Low-level design"
                hint="Classes, interfaces and patterns for one component."
                items={r.lldQuestions}
              />
            ) : null}
            {r.hldQuestions.length ? (
              <DesignSection
                title="System design"
                hint="Services, databases, caching and scale for a whole system."
                items={r.hldQuestions}
              />
            ) : null}
          </div>
        ) : tab === "technical" ? (
          <div className="space-y-4">
            {r.fundamentals.length ? (
              <div className="flex flex-wrap gap-1.5">
                {r.fundamentals.map((f) => (
                  <span key={f} className="rounded-full bg-surface-container-high px-2.5 py-1 text-[12px] text-fg-variant">
                    {f}
                  </span>
                ))}
              </div>
            ) : null}
            <QuestionList items={r.technicalQuestions} />
          </div>
        ) : tab === "behavioral" ? (
          <div className="space-y-4">
            {r.behavioral.framework ? (
              <p className="text-[13px] text-fg-variant">
                They assess <span className="font-medium text-fg">{r.behavioral.framework}</span>.
              </p>
            ) : null}
            <QuestionList items={r.behavioral.questions} />
          </div>
        ) : (
          <ul className="space-y-1.5 text-[13px]">
            {r.sources.map((s) => (
              <li key={s.url}>
                <a href={s.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-primary-ink hover:underline">
                  <ExternalLink className="h-3 w-3" />
                  {pageLabel(s.url, s.title)}
                </a>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

function DsaTab({ dsa }: { dsa: NonNullable<CompanyResearchData["dsa"]> }) {
  const [showAll, setShowAll] = useState(false);
  const max = dsa.topTopics[0]?.share ?? 1;
  const problems = showAll ? dsa.problems : dsa.problems.slice(0, 15);
  const window = { "30d": "30 days", "3m": "3 months", "6m": "6 months" } as const;

  return (
    <div className="grid gap-6 md:grid-cols-[240px_1fr]">
      <div>
        <p className="mb-2 text-[13px] font-medium text-fg">Favourite topics (6 months)</p>
        <ul className="space-y-1.5">
          {dsa.topTopics.slice(0, 10).map((t) => (
            <li key={t.topic} className="text-[12px]">
              <div className="flex justify-between text-fg-variant">
                <span>{t.topic}</span>
                <span className="tabular-nums">{Math.round(t.share * 100)}%</span>
              </div>
              <div className="mt-0.5 h-1 rounded-full bg-surface-container-high">
                <div className="h-full rounded-full bg-primary" style={{ width: `${(t.share / max) * 100}%` }} />
              </div>
            </li>
          ))}
        </ul>
      </div>
      <div>
        <p className="mb-2 text-[13px] font-medium text-fg">Most recently asked</p>
        <ul className="divide-y divide-outline-subtle">
          {problems.map((p) => (
            <li key={p.slug} className="flex items-center gap-3 py-2 text-[13px]">
              <a
                href={`https://leetcode.com/problems/${p.slug}/`}
                target="_blank"
                rel="noreferrer"
                className="min-w-0 flex-1 truncate text-fg hover:text-primary-ink hover:underline"
              >
                {p.title}
              </a>
              <span className="hidden text-[11px] text-fg-muted sm:inline">last {window[p.window]}</span>
              <DifficultyPill difficulty={p.difficulty} />
            </li>
          ))}
        </ul>
        {dsa.problems.length > 15 ? (
          <button
            type="button"
            onClick={() => setShowAll((v) => !v)}
            className="mt-2 text-[12px] font-medium text-primary-ink hover:underline"
          >
            {showAll ? "Show fewer" : `Show all ${dsa.problems.length}`}
          </button>
        ) : null}
        <p className="mt-3 text-[11px] text-fg-muted">
          From LeetCode&apos;s company tags via a public community dataset.
        </p>
      </div>
    </div>
  );
}

function DesignSection({
  title,
  hint,
  items,
}: {
  title: string;
  hint: string;
  items: SourcedQuestion[];
}) {
  return (
    <div>
      <p className="text-[13px] font-medium text-fg">{title}</p>
      <p className="mb-2.5 text-[12px] text-fg-muted">{hint}</p>
      <QuestionList items={items} />
    </div>
  );
}

function QuestionList({ items }: { items: Array<SourcedQuestion & { topic?: string }> }) {
  if (!items.length) return <p className="text-[13px] text-fg-muted">Nothing reported recently.</p>;
  return (
    <ol className="space-y-2.5">
      {items.map((q, i) => (
        <li key={i} className="flex gap-3 text-[13px]">
          <span className="w-5 shrink-0 text-right tabular-nums text-fg-muted">{i + 1}.</span>
          <div className="min-w-0">
            <p className="text-fg">
              {q.topic ? <span className="mr-1.5 text-[11px] font-medium text-primary-ink">{q.topic}</span> : null}
              {q.question}
            </p>
            {q.url ? (
              <a href={q.url} target="_blank" rel="noreferrer" className="text-[11px] text-fg-muted hover:text-primary-ink hover:underline">
                {q.source}
              </a>
            ) : (
              <span className="text-[11px] text-fg-muted">{q.source}</span>
            )}
          </div>
        </li>
      ))}
    </ol>
  );
}

function pageLabel(url: string, title: string) {
  try {
    const u = new URL(url);
    const slug = u.pathname.split("/").filter(Boolean).pop()?.replace(/[-_]+/g, " ");
    return `${u.hostname.replace(/^www\./, "")}${slug ? ` — ${decodeURIComponent(slug).slice(0, 70)}` : ""}`;
  } catch {
    return title || url;
  }
}

function Panel({ children }: { children: React.ReactNode }) {
  return <section className="rounded-[14px] border border-outline-subtle bg-surface-container p-6">{children}</section>;
}
