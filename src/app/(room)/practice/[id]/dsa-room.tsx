"use client";

/**
 * Coding room for DSA rounds: problem on the left, editor on the right,
 * Alex on a live voice call underneath.
 *
 *   Talk mode   — mic open, normal conversation (clarify, approach, review).
 *   Coding mode — mic closed; hold "Talk" (or the Option/Alt key) to ask
 *                 something. Alex is told to stay quiet.
 *   Submit      — sends the code to Alex and switches back to Talk mode.
 *
 * Alex never sees the screen; code reaches it only through system notes.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import {
  ArrowLeft,
  Code2,
  Loader2,
  Mic,
  MicOff,
  PhoneOff,
  RotateCcw,
  Send,
  MessageSquare,
} from "lucide-react";
import { toast } from "sonner";
import type { CodeLanguage, DsaProblem, InterviewCode } from "@/db/schema";
import { Button, buttonVariants } from "@/components/ui/button";
import { DifficultyPill } from "@/components/ui/difficulty-pill";
import { TranscriptView } from "@/components/interview/transcript-view";
import { useLiveInterview, type Turn } from "@/components/interview/use-live-interview";
import { cn } from "@/lib/utils";
import { api } from "@/trpc/react";
import { Caption, Lobby, Orb, Timer, statusLine } from "./room";

const Editor = dynamic(() => import("@monaco-editor/react").then((m) => m.default), {
  ssr: false,
  loading: () => <div className="grid h-full place-items-center text-[13px] text-fg-muted">Loading editor…</div>,
});

const LANGUAGES: Array<{ id: CodeLanguage; label: string; monaco: string }> = [
  { id: "python3", label: "Python", monaco: "python" },
  { id: "java", label: "Java", monaco: "java" },
  { id: "cpp", label: "C++", monaco: "cpp" },
  { id: "javascript", label: "JavaScript", monaco: "javascript" },
];

type Mode = "talk" | "coding";

export function DsaRoom({
  id,
  title,
  backHref,
  problem,
  savedCode,
  minutes,
  initialStatus,
  initialTranscript,
}: {
  id: string;
  title: string;
  backHref: string;
  problem: DsaProblem;
  savedCode: InterviewCode | null;
  minutes: number;
  initialStatus: "scheduled" | "in_progress" | "completed" | "cancelled";
  initialTranscript: Turn[];
}) {
  const call = useLiveInterview({ id, initialTranscript });
  const design = problem.kind === "lld";
  const router = useRouter();
  const { resolvedTheme } = useTheme();

  // ── Code ──────────────────────────────────────────────────────
  const firstLang = savedCode?.language ?? (problem.snippets.python3 != null ? "python3" : LANGUAGES[0]!.id);
  const [language, setLanguage] = useState<CodeLanguage>(firstLang);
  // Keep each language's code separately, so switching doesn't lose work.
  const [sources, setSources] = useState<Partial<Record<CodeLanguage, string>>>(() =>
    savedCode ? { [savedCode.language]: savedCode.source } : {},
  );
  const source = sources[language] ?? problem.snippets[language] ?? "";
  const starter = problem.snippets[language] ?? "";
  const codeRef = useRef({ language, source });
  useEffect(() => {
    codeRef.current = { language, source };
  }, [language, source]);

  const save = api.interview.saveCode.useMutation();
  const saveRef = useRef(save.mutateAsync);
  useEffect(() => {
    saveRef.current = save.mutateAsync;
  }, [save.mutateAsync]);

  // Autosave 1.5 s after the last keystroke.
  useEffect(() => {
    if (initialStatus === "completed") return;
    const t = setTimeout(() => {
      void saveRef.current({ id, language, source }).catch(() => {});
    }, 1500);
    return () => clearTimeout(t);
  }, [id, initialStatus, language, source]);

  const codeNote = useCallback(
    (lead: string) => {
      const { language: lang, source: src } = codeRef.current;
      const label = LANGUAGES.find((l) => l.id === lang)?.label ?? lang;
      return `[System note: ${lead}\nCurrent code (${label}):\n\`\`\`\n${src.trim() || "(empty)"}\n\`\`\`]`;
    },
    [],
  );

  // ── Modes ─────────────────────────────────────────────────────
  const [mode, setMode] = useState<Mode>("talk");
  const [talking, setTalking] = useState(false); // holding push-to-talk
  const live = call.status === "live" || call.status === "reconnecting";
  const inCall = live || call.status === "ending";

  const startCoding = () => {
    setMode("coding");
    call.setMute(true);
    call.sendNote(
      "[System note: the candidate has started coding. Stay completely silent unless they talk to you.]",
      false,
    );
  };
  const backToTalk = () => {
    setMode("talk");
    call.setMute(false);
    call.sendNote(codeNote("the candidate paused coding to talk with you."), false);
  };

  const holdStart = useCallback(() => {
    if (mode !== "coding" || talking || !live) return;
    setTalking(true);
    call.sendNote(codeNote("the candidate is asking you something while coding. Answer briefly."), false);
    call.setMute(false);
  }, [call, codeNote, live, mode, talking]);
  const holdEnd = useCallback(() => {
    if (!talking) return;
    setTalking(false);
    call.setMute(true);
  }, [call, talking]);

  // Option/Alt held = push-to-talk while coding.
  useEffect(() => {
    if (mode !== "coding") return;
    const down = (e: KeyboardEvent) => {
      if (e.key === "Alt" && !e.repeat) holdStart();
    };
    const up = (e: KeyboardEvent) => {
      if (e.key === "Alt") holdEnd();
    };
    window.addEventListener("keydown", down, true);
    window.addEventListener("keyup", up, true);
    window.addEventListener("blur", holdEnd);
    return () => {
      window.removeEventListener("keydown", down, true);
      window.removeEventListener("keyup", up, true);
      window.removeEventListener("blur", holdEnd);
    };
  }, [holdEnd, holdStart, mode]);

  const [submitting, setSubmitting] = useState(false);
  const submit = async () => {
    setSubmitting(true);
    try {
      await save.mutateAsync({ id, ...codeRef.current, submitted: true });
      setMode("talk");
      setTalking(false);
      call.setMute(false);
      call.sendNote(codeNote("the candidate submitted this code. Review it now."), true);
      toast.success("Code sent to Alex.");
    } catch {
      toast.error("Couldn't send your code. Try again.");
    } finally {
      setSubmitting(false);
    }
  };

  // When the call (re)connects, give Alex the current code for context.
  const lastStatus = useRef(call.status);
  useEffect(() => {
    if (call.status === "live" && lastStatus.current !== "live" && codeRef.current.source.trim() !== starter.trim()) {
      call.sendNote(codeNote("context after (re)connecting — this is the candidate's code so far."), false);
    }
    lastStatus.current = call.status;
  }, [call, call.status, codeNote, starter]);

  const endCall = async () => {
    await saveRef.current({ id, ...codeRef.current }).catch(() => {});
    await call.end("user_ended");
  };

  // ── Ended → feedback ─────────────────────────────────────────
  const alreadyEnded = initialStatus === "completed" || initialStatus === "cancelled";
  const ended = call.status === "ended" || (alreadyEnded && call.status === "idle");
  useEffect(() => {
    if (ended) router.replace(`/practice/${id}/feedback`);
  }, [ended, id, router]);

  const [leftTab, setLeftTab] = useState<"problem" | "transcript">("problem");
  const showProblem = inCall || initialStatus === "in_progress";

  return (
    <div className="flex h-svh flex-col">
      {/* Header */}
      <header className="flex h-14 shrink-0 items-center gap-3 border-b border-outline-subtle px-4">
        <Link href={backHref} className={buttonVariants({ variant: "ghost", size: "icon" })} aria-label="Back">
          <ArrowLeft className="h-4 w-4" />
        </Link>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[14px] font-medium">{title}</p>
          <p className="truncate text-[12px] text-fg-muted">
            {showProblem ? problem.title : design ? "Design interview" : "Coding interview"}
          </p>
        </div>
        {inCall ? (
          <span
            className={cn(
              "hidden rounded-full px-2.5 py-1 text-[12px] font-medium sm:inline",
              mode === "coding" ? "bg-surface-container-high text-fg" : "bg-primary/15 text-primary-ink",
            )}
          >
            {mode === "coding" ? (talking ? "Talking to Alex" : "Coding · Alex is quiet") : "Talking"}
          </span>
        ) : null}
        {inCall && call.remainingSec != null ? <Timer sec={call.remainingSec} /> : null}
      </header>

      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        {/* Left: problem / transcript */}
        <section className="flex max-h-[40svh] min-h-0 flex-col border-b border-outline-subtle lg:max-h-none lg:w-[42%] lg:border-b-0 lg:border-r">
          <div role="tablist" className="flex shrink-0 gap-1 border-b border-outline-subtle px-3 pt-2">
            {(
              [
                ["problem", "Problem"],
                ["transcript", "Transcript"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                role="tab"
                aria-selected={leftTab === key}
                onClick={() => setLeftTab(key)}
                className={cn(
                  "-mb-px border-b-2 px-3 pb-2 text-[13px] font-medium",
                  leftTab === key ? "border-primary text-fg" : "border-transparent text-fg-muted hover:text-fg",
                )}
              >
                {label}
              </button>
            ))}
          </div>
          {leftTab === "problem" ? (
            <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
              {showProblem ? (
                <>
                  <div className="mb-3 flex flex-wrap items-center gap-2">
                    <h1 className="text-[18px] font-medium">{problem.title}</h1>
                    <DifficultyPill difficulty={problem.difficulty} />
                  </div>
                  <div className="mb-4 flex flex-wrap gap-1">
                    {problem.topics.map((t) => (
                      <span key={t.slug} className="rounded-full border border-outline-subtle px-2 py-0.5 text-[11px] text-fg-muted">
                        {t.name}
                      </span>
                    ))}
                  </div>
                  <div
                    className="problem-statement text-[14px] leading-relaxed text-fg"
                    // Sanitised server-side (src/server/dsa/leetcode.ts).
                    dangerouslySetInnerHTML={{ __html: problem.html }}
                  />
                </>
              ) : (
                <p className="text-[13px] text-fg-muted">The problem appears when the interview starts.</p>
              )}
            </div>
          ) : (
            <TranscriptView turns={call.turns} live={call.live} follow className="flex-1" />
          )}
        </section>

        {/* Right: editor + controls */}
        <section className="flex min-h-0 flex-1 flex-col">
          {!inCall ? (
            <div className="flex flex-1 items-center justify-center p-6">
              <Lobby
                blurb={
                  design
                    ? "Alex will give you one system to design. Clarify the requirements, name the main classes, then write them here while Alex stays quiet, and submit for review."
                    : "Alex will give you one coding problem. Talk through your approach first, then code it here while Alex stays quiet, and submit for review."
                }
                minutes={minutes}
                rejoin={initialStatus === "in_progress"}
                starting={call.status === "starting"}
                error={call.error}
                onStart={call.start}
              />
            </div>
          ) : (
            <>
              <div className="flex shrink-0 items-center gap-2 border-b border-outline-subtle px-3 py-2">
                <Code2 className="h-4 w-4 text-fg-muted" />
                <select
                  aria-label="Language"
                  value={language}
                  onChange={(e) => setLanguage(e.target.value as CodeLanguage)}
                  className="h-8 rounded-[8px] border border-outline-subtle bg-surface-container-low px-2 text-[13px] text-fg"
                >
                  {LANGUAGES.filter((l) => problem.snippets[l.id] != null).map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.label}
                    </option>
                  ))}
                </select>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setSources((s) => ({ ...s, [language]: starter }))}
                  title="Reset to starter code"
                >
                  <RotateCcw className="h-3.5 w-3.5" /> Reset
                </Button>
                <span className="ml-auto text-[11px] text-fg-muted">
                  {save.isPending ? "Saving…" : "Saved"}
                </span>
              </div>
              <div className="min-h-0 flex-1">
                <Editor
                  language={LANGUAGES.find((l) => l.id === language)?.monaco}
                  value={source}
                  onChange={(v) => setSources((s) => ({ ...s, [language]: v ?? "" }))}
                  theme={resolvedTheme === "light" ? "light" : "vs-dark"}
                  options={{
                    fontSize: 14,
                    minimap: { enabled: false },
                    scrollBeyondLastLine: false,
                    tabSize: 4,
                    automaticLayout: true,
                    // It's an interview: no autocomplete doing the work.
                    quickSuggestions: false,
                    suggestOnTriggerCharacters: false,
                    wordBasedSuggestions: "off",
                    parameterHints: { enabled: false },
                  }}
                />
              </div>

              {/* Call controls */}
              <div className="flex shrink-0 flex-wrap items-center gap-3 border-t border-outline-subtle px-4 py-3">
                <Orb levels={call.levels} small />
                <div className="min-w-0 flex-1">
                  <p className="text-[12px] text-fg-muted" aria-live="polite">
                    {mode === "coding" && !talking
                      ? "Alex is listening quietly. Hold Talk (or Option/Alt) to ask something."
                      : statusLine(call.status, call.live?.role)}
                  </p>
                  <div className="line-clamp-2 text-[13px]">
                    <Caption live={call.live} last={call.turns[call.turns.length - 1]} />
                  </div>
                </div>

                {mode === "talk" ? (
                  <>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={call.toggleMute}
                      aria-pressed={call.muted}
                      disabled={call.status === "ending"}
                    >
                      {call.muted ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
                      {call.muted ? "Unmute" : "Mute"}
                    </Button>
                    <Button size="sm" onClick={startCoding} disabled={!live}>
                      <Code2 className="h-3.5 w-3.5" /> {design ? "Start writing" : "Start coding"}
                    </Button>
                  </>
                ) : (
                  <>
                    <Button
                      variant={talking ? "primary" : "secondary"}
                      size="sm"
                      onPointerDown={holdStart}
                      onPointerUp={holdEnd}
                      onPointerLeave={holdEnd}
                      disabled={!live}
                      className="select-none"
                    >
                      <Mic className="h-3.5 w-3.5" /> {talking ? "Listening…" : "Hold to talk"}
                    </Button>
                    <Button variant="ghost" size="sm" onClick={backToTalk} disabled={!live}>
                      <MessageSquare className="h-3.5 w-3.5" /> Talk mode
                    </Button>
                  </>
                )}
                <Button size="sm" onClick={() => void submit()} disabled={!live || submitting}>
                  {submitting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                  {design ? "Submit design" : "Submit code"}
                </Button>
                <Button
                  variant="danger"
                  size="sm"
                  onClick={() => void endCall()}
                  disabled={call.status === "ending"}
                >
                  {call.status === "ending" ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <PhoneOff className="h-3.5 w-3.5" />
                  )}
                  End
                </Button>
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
