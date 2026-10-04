"use client";

import {
  Bot,
  CheckCircle2,
  Code2,
  Headphones,
  Loader2,
  MessageSquareText,
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  Square,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { MicButton } from "./mic-button";
import { WaveformPulse } from "./waveform-pulse";

export type CallState =
  | "connecting"
  | "listening"
  | "hearing"
  | "thinking"
  | "speaking"
  | "muted"
  | "coding"
  | "asking";

export type InterviewPhase = "discuss" | "coding" | "review";

const COPY: Record<CallState, { label: string; sub: string }> = {
  connecting: {
    label: "Connecting mic…",
    sub: "Allow microphone access if your browser asks.",
  },
  listening: {
    label: "Your turn — just talk",
    sub: "Pause for a moment when you're done.",
  },
  hearing: { label: "Listening…", sub: "" },
  thinking: {
    label: "Interviewer is thinking…",
    sub: "Keep going if you weren't finished.",
  },
  speaking: {
    label: "Interviewer speaking",
    sub: "Press Space or Interrupt to cut in.",
  },
  muted: { label: "You're muted", sub: "Unmute to keep talking." },
  coding: {
    label: "Coding — mic paused",
    sub: "Hold the mic (or Space) to ask a question. Click I'm done to submit.",
  },
  asking: { label: "Asking a question…", sub: "Release to send it." },
};

/**
 * The voice-call surface that replaces the chat composer in call mode:
 * state orb + live caption + controls for the current interview phase.
 * Purely presentational — the live room owns all call logic.
 */
export function CallPanel({
  joined,
  state,
  caption,
  phase,
  muted,
  canFinishCoding,
  disabled,
  pttListening,
  pttSupported,
  onJoin,
  onLeave,
  onUseText,
  onToggleMute,
  onInterrupt,
  onStartCoding,
  onResumeTalking,
  onDoneCoding,
  onPttPress,
  onPttRelease,
}: {
  joined: boolean;
  state: CallState;
  caption: string;
  phase: InterviewPhase;
  muted: boolean;
  canFinishCoding: boolean;
  disabled: boolean;
  pttListening: boolean;
  pttSupported: boolean;
  onJoin: () => void;
  onLeave: () => void;
  onUseText: () => void;
  onToggleMute: () => void;
  onInterrupt: () => void;
  onStartCoding: () => void;
  onResumeTalking: () => void;
  onDoneCoding: () => void;
  onPttPress: () => void;
  onPttRelease: () => void;
}) {
  if (!joined) {
    return (
      <div className="flex items-center gap-3">
        <span className="bg-primary-container text-on-primary-container grid h-10 w-10 shrink-0 place-items-center rounded-full">
          <Phone className="h-4.5 w-4.5" strokeWidth={2} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-fg text-[13.5px] font-medium">Voice call ready</p>
          <p className="text-fg-muted flex items-center gap-1 text-[12px]">
            <Headphones className="h-3.5 w-3.5" strokeWidth={2} />
            Headphones work best — the mic pauses while the interviewer talks.
          </p>
        </div>
        <button
          type="button"
          onClick={onUseText}
          className="text-fg-muted hover:text-fg text-[12px] font-medium underline-offset-2 [transition:color_var(--dur-hover)_var(--ease-out)] hover:underline"
        >
          Use text instead
        </button>
        <Button size="sm" onClick={onJoin} disabled={disabled}>
          <Phone className="h-3.5 w-3.5" strokeWidth={2} />
          Join call
        </Button>
      </div>
    );
  }

  const copy = COPY[state];
  const sub = state === "hearing" || state === "asking" ? caption : copy.sub;

  return (
    <div className="flex items-center gap-3">
      <CallOrb state={state} />

      <div className="min-w-0 flex-1" aria-live="polite">
        <p className="text-fg text-[13.5px] font-medium">{copy.label}</p>
        <p
          className={cn(
            "truncate text-[12px]",
            state === "hearing" || state === "asking" ? "text-fg" : "text-fg-muted",
          )}
          title={sub}
        >
          {sub || " "}
        </p>
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        {state === "speaking" && (
          <Button size="sm" variant="secondary" onClick={onInterrupt}>
            <Square className="h-3 w-3 fill-current" strokeWidth={2} />
            Interrupt
          </Button>
        )}

        {phase === "coding" ? (
          <>
            <MicButton
              listening={pttListening}
              supported={pttSupported}
              disabled={disabled}
              onPress={onPttPress}
              onRelease={onPttRelease}
            />
            <Button
              size="sm"
              variant="ghost"
              onClick={onResumeTalking}
              disabled={disabled}
              title="Go back to discussing out loud"
            >
              <MessageSquareText className="h-3.5 w-3.5" strokeWidth={2} />
              Talk it through
            </Button>
            <Button
              size="sm"
              onClick={onDoneCoding}
              disabled={disabled || !canFinishCoding}
              title={canFinishCoding ? undefined : "Write some code first"}
            >
              <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={2} />
              I&apos;m done — submit
            </Button>
          </>
        ) : (
          <>
            <Button
              size="icon"
              variant={muted ? "danger" : "secondary"}
              onClick={onToggleMute}
              aria-label={muted ? "Unmute" : "Mute"}
              aria-pressed={muted}
              className="h-8 w-8"
            >
              {muted ? (
                <MicOff className="h-3.5 w-3.5" strokeWidth={2} />
              ) : (
                <Mic className="h-3.5 w-3.5" strokeWidth={2} />
              )}
            </Button>
            <Button
              size="sm"
              variant="secondary"
              onClick={onStartCoding}
              disabled={disabled}
              title="Pause the call and write your code"
            >
              <Code2 className="h-3.5 w-3.5" strokeWidth={2} />
              Start coding
            </Button>
          </>
        )}

        <Button
          size="icon"
          variant="ghost"
          onClick={onLeave}
          aria-label="Leave call (switch to text chat)"
          title="Leave call — switch to text chat"
          className="h-8 w-8"
        >
          <PhoneOff className="h-3.5 w-3.5" strokeWidth={2} />
        </Button>
      </div>
    </div>
  );
}

/** Avatar with a state ring: who has the floor, at a glance. */
function CallOrb({ state }: { state: CallState }) {
  const ring =
    state === "speaking"
      ? "ring-primary"
      : state === "hearing" || state === "listening" || state === "asking"
        ? "ring-success"
        : state === "muted"
          ? "ring-danger/60"
          : "ring-outline";
  return (
    <span className="relative grid h-11 w-11 shrink-0 place-items-center">
      {(state === "speaking" || state === "hearing") && (
        <span
          className={cn(
            "absolute inset-0 rounded-full opacity-40 motion-safe:animate-ping",
            state === "speaking" ? "bg-primary/40" : "bg-success/40",
          )}
        />
      )}
      <span
        className={cn(
          "bg-primary-container text-on-primary-container relative grid h-11 w-11 place-items-center rounded-full ring-2 [transition:box-shadow_var(--dur-hover)_var(--ease-out)]",
          ring,
        )}
      >
        {state === "thinking" || state === "connecting" ? (
          <Loader2 className="h-4.5 w-4.5 motion-safe:animate-spin" strokeWidth={2} />
        ) : state === "speaking" ? (
          <WaveformPulse mode="speaking" />
        ) : state === "hearing" || state === "asking" ? (
          <WaveformPulse mode="listening" />
        ) : state === "coding" ? (
          <Code2 className="h-4.5 w-4.5" strokeWidth={2} />
        ) : state === "muted" ? (
          <MicOff className="h-4.5 w-4.5" strokeWidth={2} />
        ) : (
          <Bot className="h-4.5 w-4.5" strokeWidth={2} />
        )}
      </span>
    </span>
  );
}
