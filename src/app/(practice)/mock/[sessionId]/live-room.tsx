"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { inferRouterOutputs } from "@trpc/server";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowLeft,
  Bot,
  ChevronDown,
  ExternalLink,
  Lightbulb,
  Loader2,
  PhoneOff,
  SendHorizontal,
  Sparkles,
  Timer,
  User,
  CheckCircle2,
} from "lucide-react";
import { toast } from "sonner";
import type { AppRouter } from "@/server/root";
import type { MockTranscriptEntry } from "@/db/schema";
import { api } from "@/trpc/react";
import { cn } from "@/lib/utils";
import { usePreferredLanguage } from "@/lib/use-preferred-language";
import { formatClock, mockTitle } from "@/lib/mock-format";
import { Button } from "@/components/ui/button";
import { DifficultyPill } from "@/components/ui/difficulty-pill";
import { CodeRunner, type RunResult } from "@/components/dsa/code-runner";
import { CompanyLogo } from "@/components/mock/company-logo";

type Session = inferRouterOutputs<AppRouter>["mock"]["getSession"];

const DONE_TEXT = "I'm done with my solution — ready for review.";

/**
 * The live mock room. Left (55%): problem on top, interviewer chat below,
 * composer pinned to the bottom. Right (45%): the shared CodeRunner, wired
 * to `mock.runCode` so nothing here touches practice progress.
 *
 * Interviewer turns stream over SSE from POST /api/mock/stream. The current
 * editor code rides along with every message, so the interviewer always
 * sees what's on screen without a per-keystroke feed.
 */
export function LiveRoom({ session }: { session: Session }) {
  const router = useRouter();

  // ── Transcript + streaming state ──
  const [transcript, setTranscript] = useState<MockTranscriptEntry[]>(
    session.transcript,
  );
  const [streamText, setStreamText] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [draft, setDraft] = useState("");
  const turnsUsed = transcript.filter((e) => e.role === "candidate").length;
  const turnsLeft = session.maxTurns - turnsUsed;

  // ── Editor state ──
  const [code, setCode] = useState(session.finalCode ?? "");
  const [stdin, setStdin] = useState("");
  const [language, setLanguage] = usePreferredLanguage(session.language);
  const [result, setResult] = useState<RunResult | null>(null);

  // ── End flow ──
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [problemOpen, setProblemOpen] = useState(true);

  const run = api.mock.runCode.useMutation({
    onSuccess: (res) => {
      setResult(res);
      if (res.exitCode === -1) toast.error(res.stderr);
    },
    onError: (e) => toast.error(e.message),
  });
  const saveCode = api.mock.saveCode.useMutation();
  const end = api.mock.end.useMutation({
    onSuccess: (res) => {
      if (!res.ok) toast.error(res.error);
      router.replace(`/mock/${session.id}/feedback`);
    },
    onError: (e) => toast.error(e.message),
  });
  const ending = end.isPending || end.isSuccess;

  const doRun = useCallback(() => {
    run.mutate({ sessionId: session.id, language, code, stdin: stdin || undefined });
  }, [run, session.id, language, code, stdin]);

  // Debounced code snapshot so a reload / resume keeps the editor.
  const firstRender = useRef(true);
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    const t = window.setTimeout(() => {
      saveCode.mutate({ sessionId: session.id, code, language });
    }, 3000);
    return () => window.clearTimeout(t);
    // saveCode is stable; deps are the values we're saving.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, language]);

  // ── Timer (server-anchored so a skewed client clock doesn't drift) ──
  const [clockOffset] = useState(
    () => new Date(session.serverNow).getTime() - Date.now(),
  );
  const startedAtMs = session.startedAt
    ? new Date(session.startedAt).getTime()
    : Date.now();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);
  const elapsedSec = (now + clockOffset - startedAtMs) / 1000;
  const overBudget = elapsedSec >= session.durationMin * 60;

  const endInterview = useCallback(
    (reason: "user_ended" | "time_up") => {
      if (end.isPending || end.isSuccess) return;
      setConfirmEnd(false);
      end.mutate({ sessionId: session.id, reason, code, language });
    },
    [end, session.id, code, language],
  );

  // Soft budget: one nudge (toast only — no state).
  const nudged = useRef(false);
  useEffect(() => {
    if (overBudget && !nudged.current) {
      nudged.current = true;
      toast(`${session.durationMin}-minute budget reached`, {
        description: "Wrap up when you're ready — you can keep going.",
      });
    }
  }, [overBudget, session.durationMin]);

  // Hard cap: end automatically. Checked from the clock tick (an external
  // timer) via a ref, not by setting state inside an effect.
  const endRef = useRef(endInterview);
  useEffect(() => {
    endRef.current = endInterview;
  }, [endInterview]);
  useEffect(() => {
    const hardMs = session.hardTimeoutMin * 60_000;
    const id = window.setInterval(() => {
      if (Date.now() + clockOffset - startedAtMs >= hardMs) endRef.current("time_up");
    }, 1000);
    return () => window.clearInterval(id);
  }, [session.hardTimeoutMin, clockOffset, startedAtMs]);

  // ── Chat autoscroll: stick to bottom unless the user scrolled up ──
  const chatRef = useRef<HTMLDivElement>(null);
  const stickToBottom = useRef(true);
  useEffect(() => {
    const el = chatRef.current;
    if (el && stickToBottom.current) el.scrollTop = el.scrollHeight;
  }, [transcript, streamText, pending]);

  // ── Send a turn over SSE ──
  const sendTurn = useCallback(
    async (kind: "message" | "hint", text?: string) => {
      if (pending || ending) return;
      const optimistic: MockTranscriptEntry = {
        role: "candidate",
        text: kind === "hint" ? "Could I get a hint?" : text!,
        ts: Date.now(),
        ...(kind === "hint" ? { kind: "hint" as const } : {}),
      };
      setTranscript((t) => [...t, optimistic]);
      setPending(true);
      setStreamText(null);
      stickToBottom.current = true;

      const rollback = () => {
        setTranscript((t) => t.filter((e) => e !== optimistic));
        if (kind === "message" && text) setDraft(text);
      };

      try {
        const res = await fetch("/api/mock/stream", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            sessionId: session.id,
            kind,
            text,
            code: code.trim() ? code : undefined,
            language,
          }),
        });

        if (!res.ok || !res.body) {
          const err = (await res.json().catch(() => ({}))) as {
            error?: string;
            code?: string;
          };
          rollback();
          toast.error(err.error ?? "Couldn't reach the interviewer.");
          if (err.code === "time_up") endInterview("time_up");
          if (err.code === "ended") router.replace(`/mock/${session.id}/feedback`);
          return;
        }

        const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
        let buffer = "";
        let acc = "";
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += value;
          let sep: number;
          while ((sep = buffer.indexOf("\n\n")) !== -1) {
            const frame = buffer.slice(0, sep);
            buffer = buffer.slice(sep + 2);
            if (!frame.startsWith("data:")) continue;
            const ev = JSON.parse(frame.slice(5).trim()) as
              | { type: "delta"; text: string }
              | { type: "done"; text: string }
              | { type: "error"; message: string };
            if (ev.type === "delta") {
              acc += ev.text;
              setStreamText(acc);
            } else if (ev.type === "done") {
              setTranscript((t) => [
                ...t,
                {
                  role: "interviewer",
                  text: ev.text,
                  ts: Date.now(),
                  ...(kind === "hint" ? { kind: "hint" as const } : {}),
                },
              ]);
              setStreamText(null);
            } else {
              toast.error(ev.message);
              setStreamText(null);
            }
          }
        }
      } catch {
        toast.error("Connection dropped. Try sending that again.");
        setStreamText(null);
      } finally {
        setPending(false);
      }
    },
    [pending, ending, session.id, code, language, endInterview, router],
  );

  function submitDraft() {
    const text = draft.trim();
    if (!text) return;
    setDraft("");
    void sendTurn("message", text);
  }

  const title = mockTitle({
    mode: session.mode,
    companyName: session.company?.name,
    role: session.role,
    topic: session.topic,
  });
  const q = session.question;

  return (
    <div className="flex h-full flex-col">
      {/* ── Top bar ──────────────────────────────────────── */}
      <header className="border-outline-subtle bg-surface flex h-12 shrink-0 items-center gap-3 border-b px-3">
        <Link
          href="/mock"
          title="Back to lobby — this mock stays resumable"
          className="text-fg-variant hover:bg-surface-container hover:text-fg flex items-center gap-1.5 rounded-md px-2 py-1 text-[13px] font-medium [transition:color_var(--dur-hover)_var(--ease-out),background-color_var(--dur-hover)_var(--ease-out)] active:scale-[0.97]"
        >
          <ArrowLeft className="h-4 w-4" strokeWidth={2} />
          Lobby
        </Link>
        <div className="bg-outline-subtle h-5 w-px" />
        {session.company ? (
          <CompanyLogo name={session.company.name} logoUrl={session.company.logoUrl} />
        ) : (
          <span className="bg-secondary-container text-on-secondary-container grid h-6 w-6 place-items-center rounded-md">
            <Sparkles className="h-3.5 w-3.5" strokeWidth={2} />
          </span>
        )}
        <span className="text-fg truncate text-[14px] font-semibold">
          {title} <span className="text-fg-muted font-normal">· DSA round</span>
        </span>

        <div className="ml-auto flex items-center gap-2">
          <div
            className={cn(
              "flex items-center gap-1.5 rounded-md border px-2.5 py-1 font-mono text-[13px] tabular-nums",
              overBudget
                ? "border-warning/40 bg-warning/10 text-warning"
                : "border-outline-subtle bg-surface-container-low text-fg",
            )}
            title={`Budget ${session.durationMin} min · hard stop at ${session.hardTimeoutMin} min`}
          >
            <Timer className="h-3.5 w-3.5" strokeWidth={2} />
            {formatClock(elapsedSec)}
            <span className="text-fg-muted">/ {session.durationMin}:00</span>
          </div>
          <Button
            size="sm"
            variant="danger"
            onClick={() => setConfirmEnd(true)}
            disabled={ending}
          >
            <PhoneOff className="h-3.5 w-3.5" strokeWidth={2} />
            End interview
          </Button>
        </div>
      </header>

      {/* ── Two panes ────────────────────────────────────── */}
      <div className="flex min-h-0 flex-1">
        {/* Left — problem + chat (55%) */}
        <section className="bg-surface flex min-h-0 w-[55%] flex-col">
          {/* Problem */}
          <div
            className={cn(
              "border-outline-subtle shrink-0 border-b",
              problemOpen && "max-h-[45%] overflow-y-auto",
            )}
          >
            <button
              type="button"
              onClick={() => setProblemOpen((o) => !o)}
              className="bg-surface sticky top-0 z-10 flex w-full items-center gap-2 px-6 pt-4 pb-2 text-left"
              aria-expanded={problemOpen}
            >
              <span className="text-fg-muted text-[10px] font-semibold tracking-[0.06em] uppercase">
                Problem
              </span>
              <span className="text-fg truncate text-[15px] font-semibold">
                {q?.title}
              </span>
              {q && <DifficultyPill difficulty={q.difficulty} />}
              <ChevronDown
                className={cn(
                  "text-fg-muted ml-auto h-4 w-4 [transition:transform_var(--dur-hover)_var(--ease-out)]",
                  !problemOpen && "-rotate-90",
                )}
                strokeWidth={2}
              />
            </button>
            {problemOpen && (
              <div className="px-6 pb-5">
                <ProblemBody session={session} />
              </div>
            )}
          </div>

          {/* Chat */}
          <div
            ref={chatRef}
            onScroll={(e) => {
              const el = e.currentTarget;
              stickToBottom.current =
                el.scrollHeight - el.scrollTop - el.clientHeight < 80;
            }}
            className="min-h-0 flex-1 space-y-3 overflow-y-auto px-6 py-4"
          >
            {transcript.map((e, i) => (
              <ChatBubble key={`${e.ts}-${i}`} entry={e} />
            ))}
            {pending && (
              <ChatBubble
                entry={{ role: "interviewer", text: streamText ?? "", ts: 0 }}
                streaming
              />
            )}
          </div>

          {/* Composer */}
          <div className="border-outline-subtle bg-surface shrink-0 border-t px-4 py-3">
            <div className="border-outline-subtle bg-surface-container-low focus-within:border-outline flex items-end gap-2 rounded-[10px] border px-3 py-2 [transition:border-color_var(--dur-hover)_var(--ease-out)]">
              <textarea
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    submitDraft();
                  }
                }}
                rows={2}
                disabled={ending || turnsLeft <= 0}
                placeholder={
                  turnsLeft <= 0
                    ? "Turn limit reached — end the interview for feedback."
                    : "Explain your approach, ask a question… (Enter to send, Shift+Enter for a new line)"
                }
                className="text-fg placeholder:text-fg-muted max-h-40 min-h-[40px] flex-1 resize-none bg-transparent text-[13.5px] leading-relaxed focus:outline-none"
              />
              <Button
                size="icon"
                aria-label="Send"
                onClick={submitDraft}
                disabled={!draft.trim() || pending || ending || turnsLeft <= 0}
                className="h-8 w-8"
              >
                <SendHorizontal className="h-4 w-4" strokeWidth={2} />
              </Button>
            </div>
          </div>
        </section>

        <div className="bg-outline-subtle w-px shrink-0" />

        {/* Right — code (45%) */}
        <section className="bg-surface-container-low min-h-0 w-[45%] overflow-y-auto px-4 py-4">
          <CodeRunner
            code={code}
            onCodeChange={setCode}
            stdin={stdin}
            onStdinChange={setStdin}
            language={language}
            onLanguageChange={setLanguage}
            onRun={doRun}
            running={run.isPending}
            result={result}
            editorHeight="420px"
          />
          <p className="text-fg-muted mt-3 text-[11px] leading-relaxed">
            The interviewer sees this code each time you send a message. Running it
            stays between you and the compiler.
          </p>
        </section>
      </div>

      {/* ── Bottom action bar ────────────────────────────── */}
      <footer className="border-outline-subtle bg-surface flex h-12 shrink-0 items-center gap-2 border-t px-4">
        <Button
          size="sm"
          variant="secondary"
          onClick={() => void sendTurn("hint")}
          disabled={pending || ending || turnsLeft <= 0}
        >
          <Lightbulb className="h-3.5 w-3.5" strokeWidth={2} />
          Ask for hint
        </Button>
        <Button
          size="sm"
          variant="secondary"
          onClick={() => void sendTurn("message", DONE_TEXT)}
          disabled={pending || ending || turnsLeft <= 0 || !code.trim()}
          title={!code.trim() ? "Write some code first" : undefined}
        >
          <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={2} />
          I&apos;m done — ready for review
        </Button>
        <span
          className={cn(
            "ml-auto text-[12px] tabular-nums",
            turnsLeft <= 5 ? "text-warning" : "text-fg-muted",
          )}
        >
          {turnsLeft} turn{turnsLeft === 1 ? "" : "s"} left
        </span>
      </footer>

      {/* ── End confirm ──────────────────────────────────── */}
      <AnimatePresence>
        {confirmEnd && (
          <motion.div
            className="fixed inset-0 z-40 grid place-items-center bg-black/50 p-4"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={() => setConfirmEnd(false)}
          >
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-labelledby="end-title"
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.98 }}
              transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
              onClick={(e) => e.stopPropagation()}
              className="border-outline-subtle bg-surface-container w-full max-w-sm rounded-[14px] border p-5 shadow-2xl"
            >
              <h2 id="end-title" className="text-fg text-[16px] font-semibold">
                End the interview?
              </h2>
              <p className="text-fg-variant mt-1.5 text-[13px] leading-relaxed">
                Your transcript and current code get scored on correctness, optimality,
                edge cases and communication. This can&apos;t be undone.
              </p>
              <div className="mt-5 flex justify-end gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setConfirmEnd(false)}
                >
                  Keep going
                </Button>
                <Button
                  variant="danger"
                  size="sm"
                  onClick={() => endInterview("user_ended")}
                >
                  End &amp; get feedback
                </Button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── Generating feedback ──────────────────────────── */}
      <AnimatePresence>
        {ending && (
          <motion.div
            className="bg-background/85 fixed inset-0 z-50 grid place-items-center backdrop-blur-sm"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.2 }}
          >
            <div className="flex flex-col items-center gap-3 text-center">
              <Loader2 className="text-primary h-6 w-6 motion-safe:animate-spin motion-reduce:animate-pulse" />
              <p className="text-fg text-[15px] font-medium">
                Generating your feedback…
              </p>
              <p className="text-fg-muted text-[13px]">
                Scoring the transcript and your final code. Usually under 10 seconds.
              </p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

// ── Pieces ────────────────────────────────────────────────────────

function ProblemBody({ session }: { session: Session }) {
  const q = session.question;
  if (q?.descriptionHtml) {
    return (
      <div
        className="prose"
        // Sanitized at import time (src/scripts/sanitize.ts) — see practice-view.
        dangerouslySetInnerHTML={{ __html: q.descriptionHtml }}
      />
    );
  }
  const p = session.problemStatement;
  if (p) {
    return (
      <div className="prose">
        {p.statement.split(/\n{2,}/).map((para, i) => (
          <p key={i} className="whitespace-pre-wrap">
            {para}
          </p>
        ))}
        {p.examples.map((ex, i) => (
          <div
            key={i}
            className="border-outline-subtle bg-surface-container-low mb-3 rounded-md border px-3 py-2 font-mono text-[12.5px] leading-relaxed"
          >
            <div className="text-fg-muted mb-1 text-[10px] font-semibold tracking-[0.06em] uppercase">
              Example {i + 1}
            </div>
            <div>
              <span className="text-fg-muted">Input: </span>
              {ex.input}
            </div>
            <div>
              <span className="text-fg-muted">Output: </span>
              {ex.output}
            </div>
            {ex.explanation && (
              <div className="text-fg-variant font-sans text-[12.5px] whitespace-pre-wrap">
                <span className="text-fg-muted">Explanation: </span>
                {ex.explanation}
              </div>
            )}
          </div>
        ))}
        {p.constraints.length > 0 && (
          <>
            <div className="text-fg-muted mb-1 text-[10px] font-semibold tracking-[0.06em] uppercase">
              Constraints
            </div>
            <ul>
              {p.constraints.map((c, i) => (
                <li key={i} className="font-mono text-[12.5px]">
                  {c}
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    );
  }
  return (
    <p className="text-fg-variant text-[13px]">
      The interviewer will walk you through the problem in the chat below.
      {q?.leetcodeUrl && (
        <>
          {" "}
          <a
            href={q.leetcodeUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-primary inline-flex items-center gap-1 underline underline-offset-2"
          >
            Statement on LeetCode <ExternalLink className="h-3 w-3" />
          </a>
        </>
      )}
    </p>
  );
}

/** Render `inline code` spans; everything else stays plain text. */
function InlineText({ text }: { text: string }) {
  const parts = text.split(/(`[^`\n]+`)/g);
  return (
    <>
      {parts.map((part, i) =>
        part.startsWith("`") && part.endsWith("`") && part.length > 2 ? (
          <code
            key={i}
            className="bg-surface-container-high rounded px-1 py-0.5 font-mono text-[12px]"
          >
            {part.slice(1, -1)}
          </code>
        ) : (
          <span key={i}>{part}</span>
        ),
      )}
    </>
  );
}

function ChatBubble({
  entry,
  streaming,
}: {
  entry: MockTranscriptEntry;
  streaming?: boolean;
}) {
  const ai = entry.role === "interviewer";
  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
      className={cn("flex gap-2.5", !ai && "flex-row-reverse")}
    >
      <span
        className={cn(
          "mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full",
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
      <div
        className={cn(
          "max-w-[85%] rounded-[12px] px-3.5 py-2.5 text-[13.5px] leading-relaxed",
          ai
            ? "border-outline-subtle bg-surface-container text-fg rounded-tl-[4px] border"
            : "bg-primary-container/60 text-fg rounded-tr-[4px]",
        )}
      >
        {entry.kind === "hint" && (
          <div className="text-warning mb-1 flex items-center gap-1 text-[10px] font-semibold tracking-[0.06em] uppercase">
            <Lightbulb className="h-3 w-3" strokeWidth={2.5} />
            Hint
          </div>
        )}
        {streaming && !entry.text ? (
          <span
            className="flex items-center gap-1 py-1"
            aria-label="Interviewer is typing"
          >
            {[0, 1, 2].map((i) => (
              <span
                key={i}
                className="bg-fg-muted h-1.5 w-1.5 rounded-full motion-safe:animate-pulse"
                style={{ animationDelay: `${i * 150}ms` }}
              />
            ))}
          </span>
        ) : (
          <p className="break-words whitespace-pre-wrap">
            <InlineText text={entry.text} />
            {streaming && (
              <span className="bg-primary ml-0.5 inline-block h-3.5 w-[2px] translate-y-0.5 motion-safe:animate-pulse" />
            )}
          </p>
        )}
      </div>
    </motion.div>
  );
}
