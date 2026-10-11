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
  Mic,
  PhoneOff,
  Play,
  SendHorizontal,
  Sparkles,
  Square,
  Timer,
  User,
  CheckCircle2,
  Volume2,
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
import { CodeRunner } from "@/components/dsa/code-runner";
import { Switch } from "@/components/ui/switch";
import { CompanyLogo } from "@/components/mock/company-logo";
import { MicButton } from "@/components/mock/mic-button";
import { WaveformPulse } from "@/components/mock/waveform-pulse";
import {
  STT_BLOCK_MESSAGE,
  micPermissionState,
  useVoiceController,
} from "@/components/mock/voice-controller";
import { useVoiceCall, type VoiceCallFatal } from "@/components/mock/use-voice-call";
import {
  CallPanel,
  type CallState,
  type InterviewPhase,
} from "@/components/mock/call-panel";
import { useCallModePref } from "@/lib/use-voice-pref";
import { SplitHandle, usePersistedSplit } from "@/components/ui/split-handle";

type Session = inferRouterOutputs<AppRouter>["mock"]["getSession"];

/** Focus targets where Space must type a space, not start push-to-talk. */
function isTypingTarget(el: Element | null): boolean {
  if (!el) return false;
  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) return true;
  if (el instanceof HTMLSelectElement) return true;
  if (el instanceof HTMLElement && el.isContentEditable) return true;
  return !!el.closest(".cm-editor"); // CodeMirror
}

/**
 * Restore the interview phase from transcript signals (survives reloads):
 * the interviewer's "start coding" turn → coding; the candidate's
 * I'm-done turn → review.
 */
function derivePhase(transcript: MockTranscriptEntry[]): InterviewPhase {
  let phase: InterviewPhase = "discuss";
  for (const e of transcript) {
    if (e.signal === "start_coding") phase = "coding";
    if (e.signal === "done_coding") phase = "review";
  }
  return phase;
}

const FATAL_MESSAGE: Record<VoiceCallFatal, string> = {
  "not-allowed":
    "Microphone access is blocked — allow it in site settings to use the call.",
  "audio-capture": "No microphone found. Plug one in or check your input device.",
  network: "Speech recognition lost its connection. Rejoin the call to try again.",
  unsupported: "This browser can't run a voice call — use Chrome, Edge or Safari.",
};

/**
 * The live mock room. Left (55%): problem on top, interviewer chat below,
 * composer pinned to the bottom. Right (45%): the shared CodeRunner, wired
 * to `mock.runCode` so nothing here touches practice progress.
 *
 * Interviewer turns stream over SSE from POST /api/mock/stream. The current
 * editor code rides along with every message, so the interviewer always
 * sees what's on screen without a per-keystroke feed.
 *
 * Two voice modes, both browser Web Speech (no audio server):
 *   - Text mode: push-to-talk fills the composer for review, and "AI voice"
 *     reads replies aloud sentence-by-sentence as they stream.
 *   - Voice call: the mic stays open and finished turns are sent
 *     automatically (useVoiceCall endpointing). The call follows the
 *     interview phases — discuss → coding (mic off, zero AI calls) →
 *     review — switched by the interviewer's hidden start-coding signal or
 *     the Start coding / I'm done buttons.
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
  // True once push-to-talk has contributed to the current draft.
  const [draftSpoken, setDraftSpoken] = useState(false);
  // AI turns (by ts) that were read aloud this session — speaker badge.
  const [spokenReplies, setSpokenReplies] = useState<Set<number>>(() => new Set());
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const turnsUsed = transcript.filter((e) => e.role === "candidate").length;
  const turnsLeft = session.maxTurns - turnsUsed;

  // ── Editor state ──
  const [code, setCode] = useState(session.finalCode ?? "");
  const [language, setLanguage] = usePreferredLanguage(session.language);

  // ── Interview phase + voice call ──
  const [phase, setPhase] = useState<InterviewPhase>(() =>
    derivePhase(session.transcript),
  );
  const { format, setFormat } = useCallModePref();
  const [joined, setJoined] = useState(false);
  const [muted, setMuted] = useState(false);

  // ── End flow ──
  // "end" = End interview (top bar); "submit" = I'm done → submit solution.
  // Both end the mock and generate feedback; only the wording differs.
  const [confirm, setConfirm] = useState<"end" | "submit" | null>(null);
  const confirmEnd = confirm !== null;
  const [problemOpen, setProblemOpen] = useState(true);

  // ── Resizable panes (persisted per user) ──
  const colsRef = useRef<HTMLDivElement>(null);
  const leftRef = useRef<HTMLElement>(null);
  const colSplit = usePersistedSplit("preppilot:mock-room:cols", 55, {
    min: 30,
    max: 75,
  });
  const rowSplit = usePersistedSplit("preppilot:mock-room:problem", 45, {
    min: 15,
    max: 80,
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

  // ── Voice ──
  // In a call, a push-to-talk question (coding phase) goes straight out;
  // in text mode it lands in the composer for review.
  const pttToCall = useRef(false);
  const sendTurnRef = useRef<(text: string) => void>(() => {});
  const voice = useVoiceController({
    onTranscript: (text) => {
      if (pttToCall.current) {
        sendTurnRef.current(text);
        return;
      }
      setDraft((d) => (d.trim() ? `${d.trim()} ${text}` : text));
      setDraftSpoken(true);
    },
  });
  const { cancelSpeech, speakText } = voice;
  const callMode = format === "call" && voice.sttSupported;
  const inCall = callMode && joined;
  pttToCall.current = inCall;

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
      setConfirm(null);
      cancelSpeech();
      end.mutate({ sessionId: session.id, reason, code, language });
    },
    [end, session.id, code, language, cancelSpeech],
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
    async (
      kind: "message" | "hint",
      text?: string,
      opts?: {
        inputMode?: "spoken" | "typed";
        signal?: "done_coding";
        phase?: InterviewPhase;
      },
    ) => {
      if (pending || ending) return;
      const inputMode = opts?.inputMode;
      const turnPhase = opts?.phase ?? phase;
      const optimistic: MockTranscriptEntry = {
        role: "candidate",
        text: kind === "hint" ? "Could I get a hint?" : text!,
        ts: Date.now(),
        ...(kind === "hint" ? { kind: "hint" as const } : {}),
        ...(inputMode ? { inputMode } : {}),
        ...(opts?.signal ? { signal: opts.signal } : {}),
      };
      setTranscript((t) => [...t, optimistic]);
      setPending(true);
      setStreamText(null);
      stickToBottom.current = true;

      const rollback = () => {
        setTranscript((t) => t.filter((e) => e !== optimistic));
        if (kind === "message" && text && !inCall && !opts?.signal) setDraft(text);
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
            inputMode,
            phase: turnPhase,
            voiceCall: inCall,
            signal: opts?.signal,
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
        // The reply's eventual transcript ts doubles as its TTS id, so the
        // speaking indicator lands on the right bubble.
        const replyTs = Date.now();
        voice.beginReply(String(replyTs), { force: inCall });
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
              | { type: "done"; text: string; phase?: "coding" }
              | { type: "status"; message: string }
              | { type: "error"; message: string };
            if (ev.type === "status") continue; // rate-limit retry — keep "thinking"
            if (ev.type === "delta") {
              acc += ev.text;
              setStreamText(acc);
              voice.consumeIncomingDelta(ev.text);
            } else if (ev.type === "done") {
              if (voice.endReply()) {
                setSpokenReplies((prev) => new Set(prev).add(replyTs));
              }
              setTranscript((t) => [
                ...t,
                {
                  role: "interviewer",
                  text: ev.text,
                  ts: replyTs,
                  ...(kind === "hint" ? { kind: "hint" as const } : {}),
                },
              ]);
              setStreamText(null);
              if (ev.phase === "coding") {
                setPhase("coding");
                toast.success("Approach approved — time to code", {
                  description: inCall
                    ? "Mic paused. Hold the mic to ask a question — click I'm done to submit."
                    : "Click “I'm done — submit solution” when your code is ready.",
                });
              }
            } else {
              toast.error(ev.message);
              voice.cancelSpeech();
              setStreamText(null);
            }
          }
        }
      } catch {
        toast.error("Connection dropped. Try sending that again.");
        voice.cancelSpeech();
        setStreamText(null);
      } finally {
        setPending(false);
      }
    },
    [
      pending,
      ending,
      session.id,
      code,
      language,
      endInterview,
      router,
      voice,
      phase,
      inCall,
    ],
  );

  function submitDraft() {
    const text = draft.trim();
    if (!text) return;
    const mode = draftSpoken ? "spoken" : "typed";
    setDraft("");
    setDraftSpoken(false);
    // After a dictated turn, hand focus back to the page so Space is
    // push-to-talk again rather than typing into the composer.
    if (mode === "spoken") textareaRef.current?.blur();
    void sendTurn("message", text, { inputMode: mode });
  }

  // ── Phase actions ──
  // "I'm done" submits the solution: confirm, then end + score. No extra
  // review round-trip — the approach and complexity were already discussed
  // before coding, and the feedback pass judges the final code.
  const doneCoding = useCallback(() => setConfirm("submit"), []);

  // ── Voice call engine ──
  useEffect(() => {
    sendTurnRef.current = (text: string) =>
      void sendTurn("message", text, { inputMode: "spoken" });
  }, [sendTurn]);

  const handleFatal = useCallback(
    (reason: VoiceCallFatal) => {
      setJoined(false);
      cancelSpeech();
      if (reason === "not-allowed") {
        // A dismissed prompt reports the same error — only shout if blocked.
        void micPermissionState().then((st) => {
          if (st !== "prompt") toast.error(FATAL_MESSAGE[reason], { duration: 10_000 });
        });
        return;
      }
      toast.error(FATAL_MESSAGE[reason]);
    },
    [cancelSpeech],
  );
  const onUtterance = useCallback((text: string) => sendTurnRef.current(text), []);

  const micActive =
    inCall &&
    !muted &&
    phase !== "coding" &&
    !voice.speaking &&
    !voice.listening &&
    !confirmEnd &&
    !ending &&
    turnsLeft > 0;
  const call = useVoiceCall({
    active: micActive,
    holdSend: pending,
    onUtterance,
    onFatal: handleFatal,
  });

  const callState: CallState = voice.listening
    ? "asking"
    : phase === "coding"
      ? "coding"
      : muted
        ? "muted"
        : voice.speaking
          ? "speaking"
          : pending
            ? "thinking"
            : call.caption
              ? "hearing"
              : call.micOn
                ? "listening"
                : "connecting";

  function joinCall() {
    setJoined(true);
    setMuted(false);
    // The click is the user activation speech needs: (re)say the last
    // interviewer line so the call opens with their voice.
    const last = transcript[transcript.length - 1];
    if (last?.role === "interviewer" && phase !== "coding") {
      speakText(last.text, String(last.ts));
    }
  }
  function leaveCall() {
    setJoined(false);
    cancelSpeech();
    call.reset();
    setFormat("text");
  }

  // ── Speak the opener on a fresh room when AI voice is already on ──
  // (Client-side navigation from the lobby's Start click keeps the user
  // activation browsers require for speech; if it's blocked, it's silent.)
  const spokeOpener = useRef(false);
  const freshRoom = session.transcript.length === 1;
  const openerText = session.transcript[0]?.text;
  const openerTs = session.transcript[0]?.ts;
  useEffect(() => {
    if (spokeOpener.current || !freshRoom || !openerText || callMode) return;
    if (!voice.ttsSupported || !voice.ttsEnabled) return;
    spokeOpener.current = true;
    speakText(openerText, String(openerTs));
  }, [
    voice.ttsSupported,
    voice.ttsEnabled,
    freshRoom,
    openerText,
    openerTs,
    speakText,
    callMode,
  ]);

  // ── Space = push-to-talk (only when not typing) · Esc cancels ──
  const { pushToTalkPress, pushToTalkRelease, cancelListening, sttSupported } = voice;
  const listeningRef = useRef(false);
  useEffect(() => {
    listeningRef.current = voice.listening;
  }, [voice.listening]);
  const spaceHeld = useRef(false);
  const blocked = confirmEnd || ending;
  // In a call, Space only pushes-to-talk during the coding phase (the mic is
  // open otherwise); while the interviewer talks it interrupts instead.
  const callKeys = useRef({ inCall, phase, speaking: voice.speaking });
  useEffect(() => {
    callKeys.current = { inCall, phase, speaking: voice.speaking };
  }, [inCall, phase, voice.speaking]);
  useEffect(() => {
    if (!sttSupported) return;
    const down = (e: KeyboardEvent) => {
      const ck = callKeys.current;
      if (
        ck.inCall &&
        e.code === "Space" &&
        !spaceHeld.current &&
        !isTypingTarget(document.activeElement)
      ) {
        if (ck.speaking) {
          e.preventDefault();
          cancelSpeech();
          return;
        }
        if (ck.phase !== "coding") {
          e.preventDefault(); // mic is already open — just don't scroll
          return;
        }
      }
      if (e.key === "Escape" && listeningRef.current) {
        e.preventDefault();
        spaceHeld.current = false;
        cancelListening();
        return;
      }
      if (e.code !== "Space") return;
      if (spaceHeld.current) {
        e.preventDefault(); // swallow auto-repeat while held
        return;
      }
      if (e.repeat || blocked || isTypingTarget(document.activeElement)) return;
      e.preventDefault(); // no page scroll, no button activation
      spaceHeld.current = true;
      pushToTalkPress();
    };
    const up = (e: KeyboardEvent) => {
      if (e.code !== "Space" || !spaceHeld.current) return;
      e.preventDefault();
      spaceHeld.current = false;
      pushToTalkRelease();
    };
    // Alt-tab mid-hold: the keyup never arrives — treat blur as release.
    const blur = () => {
      if (!spaceHeld.current) return;
      spaceHeld.current = false;
      pushToTalkRelease();
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
    };
  }, [
    sttSupported,
    blocked,
    pushToTalkPress,
    pushToTalkRelease,
    cancelListening,
    cancelSpeech,
  ]);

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
            onClick={() => setConfirm("end")}
            disabled={ending}
          >
            <PhoneOff className="h-3.5 w-3.5" strokeWidth={2} />
            End interview
          </Button>
        </div>
      </header>

      {/* ── Two panes ────────────────────────────────────── */}
      <div ref={colsRef} className="flex min-h-0 flex-1">
        {/* Left — problem + chat (resizable, default 55%) */}
        <section
          ref={leftRef}
          className="bg-surface flex min-h-0 shrink-0 flex-col"
          style={{ width: `${colSplit.value}%` }}
        >
          {/* Problem (resizable height when open) */}
          <div
            className={cn(
              "shrink-0",
              problemOpen ? "overflow-y-auto" : "border-outline-subtle border-b",
            )}
            style={problemOpen ? { height: `${rowSplit.value}%` } : undefined}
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
          {problemOpen && (
            <SplitHandle
              direction="vertical"
              containerRef={leftRef}
              split={rowSplit}
              label="Resize problem and chat"
            />
          )}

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
              <ChatBubble
                key={`${e.ts}-${i}`}
                entry={e}
                spokenAloud={spokenReplies.has(e.ts)}
                playing={voice.speaking && voice.speakingId === String(e.ts)}
                onPlay={
                  voice.ttsSupported && e.role === "interviewer"
                    ? () =>
                        voice.speaking && voice.speakingId === String(e.ts)
                          ? voice.cancelSpeech()
                          : voice.speakText(e.text, String(e.ts))
                    : undefined
                }
              />
            ))}
            {pending && (
              <ChatBubble
                entry={{ role: "interviewer", text: streamText ?? "", ts: 0 }}
                streaming
              />
            )}
          </div>

          {/* Composer — the call panel in voice-call mode */}
          {callMode ? (
            <div className="border-outline-subtle bg-surface shrink-0 border-t px-4 py-3">
              <CallPanel
                joined={joined}
                state={callState}
                caption={voice.listening ? voice.interim : call.caption}
                phase={phase}
                muted={muted}
                canFinishCoding={!!code.trim()}
                disabled={ending || turnsLeft <= 0}
                pttListening={voice.listening}
                pttSupported={voice.sttSupported}
                onJoin={joinCall}
                onLeave={leaveCall}
                onUseText={() => setFormat("text")}
                onToggleMute={() => {
                  setMuted((m) => !m);
                  call.reset();
                }}
                onInterrupt={cancelSpeech}
                onStartCoding={() => {
                  call.reset();
                  cancelSpeech();
                  setPhase("coding");
                }}
                onResumeTalking={() => setPhase("discuss")}
                onDoneCoding={doneCoding}
                onPttPress={voice.pushToTalkPress}
                onPttRelease={voice.pushToTalkRelease}
              />
            </div>
          ) : (
            <div className="border-outline-subtle bg-surface shrink-0 border-t px-4 py-3">
              <div className="border-outline-subtle bg-surface-container-low focus-within:border-outline flex items-end gap-2 rounded-[10px] border px-3 py-2 [transition:border-color_var(--dur-hover)_var(--ease-out)]">
                <textarea
                  ref={textareaRef}
                  value={draft}
                  onChange={(e) => {
                    setDraft(e.target.value);
                    if (!e.target.value.trim()) setDraftSpoken(false);
                  }}
                  onKeyDown={(e) => {
                    if (
                      e.key === "Enter" &&
                      !e.shiftKey &&
                      !e.nativeEvent.isComposing
                    ) {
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

              {/* Voice bar */}
              <div className="mt-2 flex items-center gap-3">
                <MicButton
                  listening={voice.listening}
                  supported={voice.sttSupported}
                  unsupportedReason={
                    voice.sttBlocked ? STT_BLOCK_MESSAGE[voice.sttBlocked] : undefined
                  }
                  disabled={ending || turnsLeft <= 0}
                  onPress={voice.pushToTalkPress}
                  onRelease={voice.pushToTalkRelease}
                />
                <div
                  className="text-fg-muted flex min-w-0 flex-1 items-center gap-2 text-[12px]"
                  aria-live="polite"
                >
                  {voice.listening ? (
                    <>
                      <WaveformPulse mode="listening" />
                      <span className="text-fg truncate">
                        {voice.interim || "Listening… release to stop · Esc to cancel"}
                      </span>
                    </>
                  ) : voice.speaking ? (
                    <>
                      <WaveformPulse mode="speaking" />
                      <span className="truncate">Interviewer speaking…</span>
                      <button
                        type="button"
                        onClick={voice.cancelSpeech}
                        className="border-outline-subtle text-fg-variant hover:border-outline hover:text-fg inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium [transition:color_var(--dur-hover)_var(--ease-out),border-color_var(--dur-hover)_var(--ease-out),transform_var(--dur-press)_var(--ease-out)] active:scale-[0.97]"
                      >
                        <Square className="h-2.5 w-2.5 fill-current" strokeWidth={2} />
                        Stop
                      </button>
                    </>
                  ) : draftSpoken && draft.trim() ? (
                    <span className="truncate">
                      Check what I heard, edit if needed, then Send.
                    </span>
                  ) : voice.sttBlocked ? (
                    <span
                      className="truncate"
                      title={STT_BLOCK_MESSAGE[voice.sttBlocked]}
                    >
                      {voice.sttBlocked === "brave"
                        ? "Brave blocks voice input — use Chrome, Edge or Safari to talk."
                        : "Voice input needs Chrome, Edge or Safari — typing works everywhere."}
                    </span>
                  ) : null}
                </div>
                <label
                  className={cn(
                    "text-fg-variant flex shrink-0 items-center gap-2 text-[12px] font-medium",
                    !voice.ttsSupported && "opacity-50",
                  )}
                  title={
                    voice.ttsSupported
                      ? "Read the interviewer's replies aloud"
                      : "Speech output isn't supported in this browser"
                  }
                >
                  <Volume2 className="h-3.5 w-3.5" strokeWidth={2} />
                  AI voice
                  <Switch
                    checked={voice.ttsEnabled}
                    onCheckedChange={voice.setTtsEnabled}
                    disabled={!voice.ttsSupported}
                    aria-label="Read the interviewer's replies aloud"
                  />
                </label>
              </div>
              {voice.sttSupported && (
                <button
                  type="button"
                  onClick={() => setFormat("call")}
                  className="text-primary mt-2 text-[12px] font-medium underline-offset-2 hover:underline"
                >
                  Switch to a voice call — just talk, no Send button
                </button>
              )}
            </div>
          )}
        </section>

        <SplitHandle
          direction="horizontal"
          containerRef={colsRef}
          split={colSplit}
          label="Resize problem and code panes"
        />

        {/* Right — code (takes the rest) */}
        <section className="bg-surface-container-low min-h-0 min-w-0 flex-1 overflow-y-auto px-4 py-4">
          {session.question?.leetcodeUrl ? (
            <a
              href={session.question.leetcodeUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mb-3 flex items-center gap-2 rounded-md border border-primary/40 bg-primary-container/40 px-3 py-2 text-[12.5px] font-medium text-fg [transition:border-color_var(--dur-hover)_var(--ease-out),background-color_var(--dur-hover)_var(--ease-out)] hover:border-primary hover:bg-primary-container/70"
            >
              <ExternalLink className="h-3.5 w-3.5 text-primary" strokeWidth={2} />
              <span className="flex-1">Open this question on LeetCode</span>
              <span className="text-[11px] text-fg-muted">↗</span>
            </a>
          ) : null}
          <CodeRunner
            code={code}
            onCodeChange={setCode}
            language={language}
            onLanguageChange={setLanguage}
            editorHeight="420px"
          />
          <p className="text-fg-muted mt-3 text-[11px] leading-relaxed">
            The interviewer sees this code each time you send a message. For a
            real coding pass, hit the LeetCode link above and solve there — the
            AC syncs back to your tracker automatically.
          </p>
        </section>
      </div>

      {/* ── Bottom action bar ────────────────────────────── */}
      <footer className="border-outline-subtle bg-surface flex h-12 shrink-0 items-center gap-2 border-t px-4">
        <PhaseSteps phase={ending || confirm === "submit" ? "review" : phase} />
        <div className="bg-outline-subtle mx-1 h-5 w-px" />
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
          onClick={doneCoding}
          disabled={pending || ending || turnsLeft <= 0 || !code.trim()}
          title={!code.trim() ? "Write some code first" : undefined}
        >
          <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={2} />
          I&apos;m done — submit solution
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
            onClick={() => setConfirm(null)}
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
                {confirm === "submit" ? "Submit your solution?" : "End the interview?"}
              </h2>
              <p className="text-fg-variant mt-1.5 text-[13px] leading-relaxed">
                {confirm === "submit"
                  ? "This wraps up the interview. Your final code and the conversation get scored right away — you can't edit after submitting."
                  : "Your transcript and current code get scored on correctness, optimality, edge cases and communication. This can't be undone."}
              </p>
              <div className="mt-5 flex justify-end gap-2">
                <Button variant="secondary" size="sm" onClick={() => setConfirm(null)}>
                  {confirm === "submit" ? "Keep working" : "Keep going"}
                </Button>
                <Button
                  variant={confirm === "submit" ? "primary" : "danger"}
                  size="sm"
                  onClick={() => endInterview("user_ended")}
                >
                  {confirm === "submit"
                    ? "Submit & get feedback"
                    : "End & get feedback"}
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

const PHASES: Array<{ key: InterviewPhase; label: string }> = [
  { key: "discuss", label: "Approach" },
  { key: "coding", label: "Code" },
  { key: "review", label: "Feedback" },
];

/** Approach → Code → Feedback, the current one highlighted. */
function PhaseSteps({ phase }: { phase: InterviewPhase }) {
  const current = PHASES.findIndex((p) => p.key === phase);
  return (
    <ol
      className="flex items-center gap-1 text-[11px] font-medium"
      aria-label="Interview phase"
    >
      {PHASES.map((p, i) => (
        <li key={p.key} className="flex items-center gap-1">
          {i > 0 && <span className="bg-outline-subtle h-px w-3" aria-hidden />}
          <span
            aria-current={i === current ? "step" : undefined}
            className={cn(
              "rounded-full px-2 py-0.5 [transition:background-color_var(--dur-hover)_var(--ease-out),color_var(--dur-hover)_var(--ease-out)]",
              i === current
                ? "bg-primary-container text-on-primary-container"
                : i < current
                  ? "text-fg-variant"
                  : "text-fg-muted",
            )}
          >
            {p.label}
          </span>
        </li>
      ))}
    </ol>
  );
}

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
  spokenAloud,
  playing,
  onPlay,
}: {
  entry: MockTranscriptEntry;
  streaming?: boolean;
  /** AI turn was auto-read aloud this session. */
  spokenAloud?: boolean;
  /** This turn is being spoken right now. */
  playing?: boolean;
  /** ▶ replay (AI turns, when the browser can speak). */
  onPlay?: () => void;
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
        {(entry.kind === "hint" || entry.inputMode === "spoken") && (
          <div className="mb-1 flex items-center gap-2 text-[10px] font-semibold tracking-[0.06em] uppercase">
            {entry.kind === "hint" && (
              <span className="text-warning flex items-center gap-1">
                <Lightbulb className="h-3 w-3" strokeWidth={2.5} />
                Hint
              </span>
            )}
            {entry.inputMode === "spoken" && (
              <span
                className="text-fg-muted flex items-center gap-1"
                title="Dictated with the mic"
              >
                <Mic className="h-3 w-3" strokeWidth={2.5} />
                Spoken
              </span>
            )}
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
        {ai && !streaming && onPlay && (
          <div className="mt-1.5 flex items-center justify-end gap-2">
            {spokenAloud && !playing && (
              <Volume2
                className="text-fg-muted h-3 w-3"
                strokeWidth={2}
                aria-label="Read aloud"
              />
            )}
            <button
              type="button"
              onClick={onPlay}
              aria-label={playing ? "Stop reading this reply" : "Read this reply aloud"}
              className={cn(
                "grid h-5 w-5 place-items-center rounded-full [transition:color_var(--dur-hover)_var(--ease-out),background-color_var(--dur-hover)_var(--ease-out),transform_var(--dur-press)_var(--ease-out)] active:scale-[0.9]",
                playing
                  ? "bg-primary text-on-primary"
                  : "text-fg-muted hover:bg-surface-container-high hover:text-fg",
              )}
            >
              {playing ? (
                <Square className="h-2 w-2 fill-current" strokeWidth={2} />
              ) : (
                <Play className="ml-px h-2.5 w-2.5 fill-current" strokeWidth={2} />
              )}
            </button>
          </div>
        )}
      </div>
    </motion.div>
  );
}
