"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { format } from "date-fns";
import { motion } from "motion/react";
import {
  AlertTriangle,
  ArrowLeft,
  Bot,
  Check,
  CheckCircle2,
  ChevronDown,
  CircleAlert,
  CircleX,
  Code2,
  Lightbulb,
  Loader2,
  Mic,
  MessageSquareText,
  Plus,
  Quote,
  RotateCcw,
  Shield,
  Target,
  User,
  Zap,
} from "lucide-react";
import { toast } from "sonner";
import { api } from "@/trpc/react";
import { cn } from "@/lib/utils";
import { Button, buttonVariants } from "@/components/ui/button";
import { DifficultyPill } from "@/components/ui/difficulty-pill";
import { ScoreRing } from "@/components/mock/score-ring";
import {
  durationLabel,
  formatClock,
  mockTitle,
  scoreTone,
  topicDisplayName,
  verdictTone,
} from "@/lib/mock-format";

const CRITERION_ICON: Record<
  string,
  React.ComponentType<{ className?: string; strokeWidth?: number }>
> = {
  Correctness: Target,
  Communication: MessageSquareText,
  Optimality: Zap,
  "Edge Cases": Shield,
};

/**
 * Feedback report: score ring + verdict, 4 rubric cards, weak topics →
 * Revise, next steps, transcript + final code. Polls nothing — feedback is
 * generated synchronously by `mock.end`; if that failed, a Retry button
 * calls `mock.generateFeedback`.
 */
export function FeedbackView({ sessionId }: { sessionId: string }) {
  const router = useRouter();
  const utils = api.useUtils();
  const { data: m, isLoading, error } = api.mock.getMock.useQuery({ id: sessionId });

  const regenerate = api.mock.generateFeedback.useMutation({
    onSuccess: () => utils.mock.getMock.invalidate({ id: sessionId }),
    onError: (e) => toast.error(e.message),
  });
  const apply = api.mock.applyWeakTopics.useMutation({
    onSuccess: ({ updatedCount }) => {
      toast.success(
        updatedCount > 0
          ? `Added ${updatedCount} question${updatedCount === 1 ? "" : "s"} to Revise`
          : "No solved questions on those topics to flag yet",
      );
      void utils.mock.getMock.invalidate({ id: sessionId });
      void utils.dsa.revision.getCount.invalidate();
    },
    onError: (e) => toast.error(e.message),
  });
  const retry = api.mock.start.useMutation({
    onSuccess: ({ sessionId: next }) => router.push(`/mock/${next}`),
    onError: (e) => toast.error(e.message),
  });

  if (isLoading) {
    return (
      <div className="mx-auto max-w-5xl space-y-4">
        <div className="bg-surface-container-low h-10 w-80 animate-pulse rounded-md" />
        <div className="grid gap-4 md:grid-cols-[280px_1fr]">
          <div className="bg-surface-container-low h-[300px] animate-pulse rounded-[14px]" />
          <div className="bg-surface-container-low h-[300px] animate-pulse rounded-[14px]" />
        </div>
      </div>
    );
  }
  if (error || !m) {
    return (
      <div className="border-outline-subtle bg-surface-container mx-auto max-w-xl rounded-[14px] border p-8 text-center">
        <p className="text-fg font-medium">Mock not found.</p>
        <Link
          href="/mock"
          className={cn(buttonVariants({ variant: "secondary" }), "mt-4")}
        >
          Back to lobby
        </Link>
      </div>
    );
  }

  const title = mockTitle({
    mode: m.mode,
    companyName: m.company?.name,
    role: m.role,
    topic: m.topic,
  });
  const fb = m.feedback;
  const startedAt = m.startedAt ? new Date(m.startedAt) : null;
  const endedAt = m.endedAt ? new Date(m.endedAt) : null;
  const applied = !!m.weakTopicsAppliedAt;

  function retrySimilar(questionId: string) {
    if (!m) return;
    const durationMin = ([15, 30, 45] as const).find((d) => d === m.durationMin) ?? 30;
    const role = (["sde1", "sde2", "senior"] as const).find((r) => r === m.role);
    if (m.mode === "company" && m.company) {
      retry.mutate({
        mode: "company",
        companyId: m.company.id,
        role: role ?? "sde2",
        durationMin,
        questionId,
      });
    } else {
      retry.mutate({ mode: "progress", role, durationMin, questionId });
    }
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6 pb-10">
      {/* ── Header ─────────────────────────────────────── */}
      <header className="border-outline-subtle flex items-end justify-between gap-4 border-b pb-5">
        <div>
          <Link
            href="/mock"
            className="text-fg-muted hover:text-fg mb-2 inline-flex items-center gap-1 text-[13px] [transition:color_var(--dur-hover)_var(--ease-out)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" strokeWidth={2} />
            Mock Interview
          </Link>
          <h1 className="text-3xl font-bold">Interview feedback</h1>
          <p className="text-fg-variant mt-1 flex flex-wrap items-center gap-x-2 text-[13px]">
            <span>{title}</span>
            {m.question && (
              <>
                <span className="text-fg-muted">·</span>
                <span>{m.question.title}</span>
                <DifficultyPill difficulty={m.question.difficulty} />
              </>
            )}
            <span className="text-fg-muted">·</span>
            <span>{startedAt ? format(startedAt, "MMM d, yyyy · h:mm a") : "—"}</span>
            <span className="text-fg-muted">·</span>
            <span>{durationLabel(startedAt, endedAt)}</span>
            {m.endedReason === "time_up" && (
              <span className="border-warning/40 bg-warning/10 text-warning rounded-full border px-2 py-0.5 text-[11px]">
                Hit time limit
              </span>
            )}
          </p>
        </div>
      </header>

      {/* ── No feedback states ─────────────────────────── */}
      {!fb && (
        <div className="border-outline-subtle bg-surface-container flex gap-3 rounded-[14px] border p-5">
          <AlertTriangle
            className="text-warning mt-0.5 h-5 w-5 shrink-0"
            strokeWidth={2}
          />
          <div className="text-fg-variant flex-1 text-[13px]">
            {m.status !== "completed" ? (
              <p className="text-fg font-medium">
                This mock didn&apos;t finish, so there&apos;s nothing to score.
              </p>
            ) : m.candidateTurns === 0 ? (
              <p className="text-fg font-medium">
                You ended before answering — nothing to score this time.
              </p>
            ) : (
              <>
                <p className="text-fg font-medium">Feedback didn&apos;t generate.</p>
                <p className="mt-0.5">
                  The AI call failed or timed out. Your transcript is saved — try again.
                </p>
                <Button
                  size="sm"
                  className="mt-3"
                  onClick={() => regenerate.mutate({ sessionId })}
                  disabled={regenerate.isPending}
                >
                  {regenerate.isPending ? (
                    <Loader2 className="h-3.5 w-3.5 motion-safe:animate-spin" />
                  ) : (
                    <RotateCcw className="h-3.5 w-3.5" strokeWidth={2} />
                  )}
                  Generate feedback
                </Button>
              </>
            )}
          </div>
        </div>
      )}

      {fb && m.overallScore != null && (
        <>
          {/* ── Score + verdict ─────────────────────────── */}
          <div className="grid gap-4 md:grid-cols-[300px_1fr]">
            <section className="border-outline-subtle bg-surface-container rounded-[14px] border p-6">
              <div className="text-fg-muted mb-4 text-[10px] font-semibold tracking-[0.06em] uppercase">
                Overall score
              </div>
              <ScoreRing
                overall={m.overallScore}
                scores={{
                  correctness: fb.correctness,
                  optimality: fb.optimality,
                  edgeCases: fb.edgeCases,
                  communication: fb.communication,
                }}
              />
            </section>

            <div className="flex flex-col gap-4">
              <Verdict verdict={fb.verdict} summary={fb.summary} />

              {/* Weak topics → Revise */}
              <section className="border-outline-subtle bg-surface-container flex-1 rounded-[14px] border p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-fg text-[15px] font-semibold">Weak topics</h2>
                    <p className="text-fg-muted mt-0.5 text-[12px]">
                      {m.weakTopics.length
                        ? "Flag your solved questions on these topics so they show up in your revision queue."
                        : "No clear weak topics this time."}
                    </p>
                  </div>
                  {m.weakTopics.length > 0 &&
                    (applied ? (
                      <span className="border-success/30 bg-success/10 text-success inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-[13px] font-medium">
                        <Check className="h-3.5 w-3.5" strokeWidth={2.5} />
                        {m.reviseAddedCount
                          ? `Added ${m.reviseAddedCount} to Revise`
                          : "Nothing new to flag"}
                      </span>
                    ) : (
                      <Button
                        size="sm"
                        onClick={() => apply.mutate({ sessionId })}
                        disabled={apply.isPending}
                      >
                        {apply.isPending ? (
                          <Loader2 className="h-3.5 w-3.5 motion-safe:animate-spin" />
                        ) : (
                          <Plus className="h-3.5 w-3.5" strokeWidth={2.5} />
                        )}
                        Add to Revise
                      </Button>
                    ))}
                </div>
                {m.weakTopics.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {m.weakTopics.map((t) => (
                      <span
                        key={t}
                        className="border-primary/30 bg-primary-container/40 text-on-primary-container rounded-full border px-2.5 py-1 text-[12px] font-medium"
                      >
                        {topicDisplayName(t)}
                      </span>
                    ))}
                  </div>
                )}
                {applied && (m.reviseAddedCount ?? 0) > 0 && (
                  <Link
                    href="/dsa/revise"
                    className="text-primary mt-3 inline-block text-[12px] font-medium underline underline-offset-2"
                  >
                    Open revision queue
                  </Link>
                )}
              </section>
            </div>
          </div>

          {/* ── Rubric cards ────────────────────────────── */}
          <section className="space-y-3">
            <h2 className="text-fg text-[18px] font-semibold">Detailed evaluation</h2>
            <div className="grid gap-4 md:grid-cols-2">
              {fb.rubric.map((r, i) => (
                <RubricCard key={r.criterion} index={i} {...r} />
              ))}
            </div>
          </section>
        </>
      )}

      {/* ── Next steps ─────────────────────────────────── */}
      <section className="border-outline-subtle bg-surface-container rounded-[14px] border p-5">
        <h2 className="text-fg text-[15px] font-semibold">Next steps</h2>
        {m.suggested.length > 0 ? (
          <>
            <p className="text-fg-muted mt-0.5 text-[12px]">
              Retry with a similar question you haven&apos;t solved yet.
            </p>
            <ul className="mt-3 space-y-1.5">
              {m.suggested.map((s) => (
                <li
                  key={s.id}
                  className="border-outline-subtle bg-surface-container-low flex items-center gap-3 rounded-md border px-3 py-2"
                >
                  <span className="text-fg flex-1 truncate text-[13px]">{s.title}</span>
                  <DifficultyPill difficulty={s.difficulty} />
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => retrySimilar(s.id)}
                    disabled={retry.isPending}
                  >
                    {retry.isPending && retry.variables?.questionId === s.id ? (
                      <Loader2 className="h-3.5 w-3.5 motion-safe:animate-spin" />
                    ) : (
                      <RotateCcw className="h-3.5 w-3.5" strokeWidth={2} />
                    )}
                    Mock this
                  </Button>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p className="text-fg-muted mt-0.5 text-[12px]">
            Start another mock whenever you&apos;re ready.
          </p>
        )}
        <div className="mt-4 flex gap-2">
          <Link
            href="/mock"
            className={buttonVariants({ variant: "primary", size: "sm" })}
          >
            Back to lobby
          </Link>
          <Link
            href="/mock/history"
            className={buttonVariants({ variant: "secondary", size: "sm" })}
          >
            All mocks
          </Link>
        </div>
      </section>

      {/* ── Transcript + code ──────────────────────────── */}
      <Collapsible
        title="Interview transcript"
        meta={`${m.transcript.length} messages`}
        defaultOpen={!fb}
      >
        <ol className="space-y-4">
          {m.transcript.map((e, i) => {
            const ai = e.role === "interviewer";
            return (
              <li key={i} className="flex gap-3">
                <span
                  className={cn(
                    "mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-md",
                    ai
                      ? "bg-primary-container text-on-primary-container"
                      : "bg-surface-container-high text-fg-variant",
                  )}
                >
                  {ai ? (
                    <Bot className="h-4 w-4" strokeWidth={1.75} />
                  ) : (
                    <User className="h-4 w-4" strokeWidth={1.75} />
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 text-[12px]">
                    <span className="text-fg font-semibold">
                      {ai ? "Interviewer" : "You"}
                    </span>
                    {startedAt && (
                      <span className="text-fg-muted font-mono">
                        {formatClock((e.ts - startedAt.getTime()) / 1000)}
                      </span>
                    )}
                    {e.kind === "hint" && (
                      <span className="text-warning inline-flex items-center gap-0.5 text-[10px] font-semibold tracking-[0.06em] uppercase">
                        <Lightbulb className="h-3 w-3" strokeWidth={2.5} /> hint
                      </span>
                    )}
                    {e.kind === "code" && (
                      <span className="text-secondary inline-flex items-center gap-0.5 text-[10px] font-semibold tracking-[0.06em] uppercase">
                        <Code2 className="h-3 w-3" strokeWidth={2.5} /> shared code
                      </span>
                    )}
                    {e.inputMode === "spoken" && (
                      <span className="text-fg-muted inline-flex items-center gap-0.5 text-[10px] font-semibold tracking-[0.06em] uppercase">
                        <Mic className="h-3 w-3" strokeWidth={2.5} /> spoken
                      </span>
                    )}
                  </div>
                  <p className="text-fg-variant mt-0.5 text-[13.5px] leading-relaxed break-words whitespace-pre-wrap">
                    {e.text}
                  </p>
                </div>
              </li>
            );
          })}
        </ol>
      </Collapsible>

      {m.finalCode?.trim() && (
        <Collapsible title="Your final code" meta={m.language ?? undefined}>
          <pre className="border-outline-subtle bg-surface-container-lowest text-fg overflow-x-auto rounded-md border p-4 font-mono text-[12.5px] leading-relaxed">
            {m.finalCode}
          </pre>
        </Collapsible>
      )}

      {m.modelName && (
        <p className="text-fg-muted text-center text-[11px]">
          Interviewer model: {m.modelName}
        </p>
      )}
    </div>
  );
}

// ── Pieces ────────────────────────────────────────────────────────

function Verdict({ verdict, summary }: { verdict: string; summary: string }) {
  const tone = verdictTone(verdict);
  const v = verdict.toLowerCase();
  const Icon = v.startsWith("likely")
    ? CheckCircle2
    : v.startsWith("borderline")
      ? CircleAlert
      : CircleX;
  return (
    <section className={cn("rounded-[14px] border p-5", tone.border, tone.bg)}>
      <div className="text-fg-muted text-[10px] font-semibold tracking-[0.06em] uppercase">
        Final verdict
      </div>
      <div className="mt-2 flex items-start gap-3">
        <Icon className={cn("mt-1 h-7 w-7 shrink-0", tone.text)} strokeWidth={2} />
        <div>
          <div className={cn("text-[26px] leading-tight font-bold", tone.text)}>
            {verdict}
          </div>
          <p className="text-fg-variant mt-1 text-[13.5px] leading-relaxed">
            {summary}
          </p>
        </div>
      </div>
    </section>
  );
}

function RubricCard({
  criterion,
  score,
  note,
  notes,
  quote,
  index,
}: {
  criterion: string;
  score: number;
  note: string;
  notes?: string[];
  quote?: string;
  index: number;
}) {
  const Icon = CRITERION_ICON[criterion] ?? Target;
  return (
    <motion.section
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, delay: 0.05 * index, ease: [0.23, 1, 0.32, 1] }}
      className="border-outline-subtle bg-surface-container flex flex-col rounded-[14px] border p-5"
    >
      <div className="flex items-center gap-2">
        <Icon className="text-fg-variant h-4 w-4" strokeWidth={1.75} />
        <h3 className="text-fg flex-1 text-[15px] font-semibold">{criterion}</h3>
        <span
          className={cn(
            "border-outline-subtle bg-surface-container-low rounded border px-1.5 py-0.5 font-mono text-[12px] tabular-nums",
            scoreTone(score),
          )}
        >
          {score} / 100
        </span>
      </div>
      <div className="bg-surface-container-highest mt-3 h-1.5 overflow-hidden rounded-full">
        <motion.div
          className="bg-primary h-full rounded-full"
          initial={{ width: 0 }}
          animate={{ width: `${score}%` }}
          transition={{
            duration: 0.6,
            delay: 0.15 + 0.05 * index,
            ease: [0.23, 1, 0.32, 1],
          }}
        />
      </div>
      {notes && notes.length > 0 && (
        <ul className="text-fg-variant mt-4 space-y-1.5 text-[13px] leading-relaxed">
          {notes.map((n, i) => (
            <li key={i} className="flex gap-2">
              <span className="bg-fg-muted mt-[9px] h-1 w-1 shrink-0 rounded-full" />
              <span>{n}</span>
            </li>
          ))}
        </ul>
      )}
      {quote && (
        <blockquote className="border-primary/50 bg-surface-container-low text-fg-variant mt-4 flex gap-2 rounded-md border-l-2 px-3 py-2 text-[12.5px] leading-relaxed italic">
          <Quote
            className="text-fg-muted mt-0.5 h-3.5 w-3.5 shrink-0 not-italic"
            strokeWidth={2}
          />
          <span>{quote}</span>
        </blockquote>
      )}
      <p className="text-fg mt-auto pt-4 text-[12.5px] leading-relaxed">
        <span className="font-semibold">Improve: </span>
        {note}
      </p>
    </motion.section>
  );
}

function Collapsible({
  title,
  meta,
  defaultOpen = false,
  children,
}: {
  title: string;
  meta?: string;
  defaultOpen?: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className="border-outline-subtle bg-surface-container overflow-hidden rounded-[14px] border">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="hover:bg-surface-container-high flex w-full items-center gap-3 px-5 py-4 text-left [transition:background-color_var(--dur-hover)_var(--ease-out)]"
      >
        <span className="text-fg flex-1 text-[15px] font-semibold">{title}</span>
        {meta && <span className="text-fg-muted text-[12px]">{meta}</span>}
        <ChevronDown
          className={cn(
            "text-fg-muted h-4 w-4 [transition:transform_var(--dur-hover)_var(--ease-out)]",
            open && "rotate-180",
          )}
          strokeWidth={2}
        />
      </button>
      {open && (
        <div className="border-outline-subtle border-t px-5 py-4">{children}</div>
      )}
    </section>
  );
}
