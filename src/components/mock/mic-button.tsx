"use client";

import { Mic, MicOff } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Push-to-talk button. Hold (mouse, touch or pen) to listen, release to stop.
 * Pointer capture keeps the release on this button even if the finger/cursor
 * drifts off it; a lost capture (e.g. alt-tab mid-press) counts as release.
 *
 * Press feedback: 100ms scale(0.97) on the custom ease-out curve, like every
 * button in the app. While listening, a soft ring pulses (motion-safe only).
 */
export function MicButton({
  listening,
  supported,
  unsupportedReason,
  disabled,
  onPress,
  onRelease,
}: {
  listening: boolean;
  supported: boolean;
  /** Tooltip when the mic can't be used in this browser. */
  unsupportedReason?: string;
  disabled?: boolean;
  onPress: () => void;
  onRelease: () => void;
}) {
  const unavailable = !supported || disabled;
  // Disabled buttons swallow hover in some browsers, so the tooltip lives on
  // a wrapper span.
  return (
    <span
      className="inline-flex"
      title={
        !supported
          ? (unsupportedReason ??
            "Voice input not supported in this browser — use Chrome, Edge or Safari")
          : "Hold to speak (or hold Space)"
      }
    >
      <button
        type="button"
        disabled={unavailable}
        aria-pressed={listening}
        aria-label={listening ? "Listening — release to stop" : "Hold to speak"}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          onPress();
        }}
        onPointerUp={onRelease}
        onPointerCancel={onRelease}
        onLostPointerCapture={() => listening && onRelease()}
        onContextMenu={(e) => e.preventDefault()} // long-press on touch
        className={cn(
          "relative inline-flex h-8 touch-none items-center gap-2 rounded-full border px-3 text-[12.5px] font-medium select-none",
          "will-change-transform [transition:transform_var(--dur-press)_var(--ease-out),background-color_var(--dur-hover)_var(--ease-out),border-color_var(--dur-hover)_var(--ease-out),color_var(--dur-hover)_var(--ease-out)]",
          "active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-50",
          listening
            ? "border-danger/50 bg-danger/15 text-danger"
            : "border-outline-subtle bg-surface-container text-fg hover:border-outline hover:bg-surface-high",
        )}
      >
        {listening && (
          <span className="border-danger/40 pointer-events-none absolute -inset-1 rounded-full border motion-safe:animate-ping" />
        )}
        {supported ? (
          <Mic className="h-3.5 w-3.5" strokeWidth={2} />
        ) : (
          <MicOff className="h-3.5 w-3.5" strokeWidth={2} />
        )}
        {listening ? "Listening…" : "Hold to speak"}
        {supported && !listening && (
          <kbd className="border-outline-subtle bg-surface-container-low text-fg-muted rounded border px-1 font-mono text-[10px]">
            Space
          </kbd>
        )}
      </button>
    </span>
  );
}
