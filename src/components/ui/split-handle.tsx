"use client";

import { useCallback, useState, useSyncExternalStore } from "react";
import { cn } from "@/lib/utils";

/*
 * Draggable pane divider + persisted split size. No library — pointer
 * capture for the drag, a `separator` role for keyboard/AT users.
 *
 *   const split = usePersistedSplit("mock:cols", 55, { min: 30, max: 75 });
 *   <div ref={containerRef} className="flex">
 *     <section style={{ width: `${split.value}%` }} />
 *     <SplitHandle direction="horizontal" containerRef={containerRef} split={split} />
 *     <section className="flex-1" />
 *   </div>
 *
 * `value` is a percentage of the container along the drag axis. While
 * dragging it lives in component state (no storage writes per frame); it's
 * persisted to localStorage on release. Double-click / Enter resets.
 */

const EVENT = "preppilot:split";

function readNumber(key: string): number | null {
  try {
    const v = Number(localStorage.getItem(key));
    return Number.isFinite(v) && v > 0 ? v : null;
  } catch {
    return null;
  }
}

function writeNumber(key: string, v: number | null) {
  try {
    if (v == null) localStorage.removeItem(key);
    else localStorage.setItem(key, String(Math.round(v * 10) / 10));
  } catch {
    /* ignore — size just won't persist */
  }
  window.dispatchEvent(new Event(EVENT));
}

function subscribe(cb: () => void) {
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener("storage", cb);
  };
}

export type Split = {
  value: number;
  min: number;
  max: number;
  defaultValue: number;
  /** Live update while dragging (not persisted). */
  preview: (v: number) => void;
  /** Persist a final value. */
  commit: (v: number) => void;
  reset: () => void;
};

export function usePersistedSplit(
  storageKey: string,
  defaultValue: number,
  { min, max }: { min: number; max: number },
): Split {
  const stored = useSyncExternalStore(
    subscribe,
    () => readNumber(storageKey),
    () => null,
  );
  const [dragging, setDragging] = useState<number | null>(null);
  const clamp = useCallback((v: number) => Math.min(max, Math.max(min, v)), [min, max]);

  return {
    value: clamp(dragging ?? stored ?? defaultValue),
    min,
    max,
    defaultValue,
    preview: (v) => setDragging(clamp(v)),
    commit: (v) => {
      setDragging(null);
      writeNumber(storageKey, clamp(v));
    },
    reset: () => {
      setDragging(null);
      writeNumber(storageKey, null);
    },
  };
}

const KEY_STEP = 2; // % per arrow press

export function SplitHandle({
  direction,
  containerRef,
  split,
  label,
  className,
}: {
  /** "horizontal" = panes side by side (drag left/right). */
  direction: "horizontal" | "vertical";
  containerRef: React.RefObject<HTMLElement | null>;
  split: Split;
  label: string;
  className?: string;
}) {
  const [active, setActive] = useState(false);
  const horizontal = direction === "horizontal";

  const pctAt = (e: React.PointerEvent) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return split.value;
    return horizontal
      ? ((e.clientX - rect.left) / rect.width) * 100
      : ((e.clientY - rect.top) / rect.height) * 100;
  };

  return (
    <div
      role="separator"
      aria-label={label}
      aria-orientation={horizontal ? "vertical" : "horizontal"}
      aria-valuenow={Math.round(split.value)}
      aria-valuemin={split.min}
      aria-valuemax={split.max}
      tabIndex={0}
      title="Drag to resize · double-click to reset"
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        setActive(true);
        document.body.style.cursor = horizontal ? "col-resize" : "row-resize";
        document.body.style.userSelect = "none";
      }}
      onPointerMove={(e) => {
        if (!active) return;
        split.preview(pctAt(e));
      }}
      onPointerUp={(e) => {
        if (!active) return;
        setActive(false);
        document.body.style.cursor = "";
        document.body.style.userSelect = "";
        split.commit(pctAt(e));
      }}
      onLostPointerCapture={() => {
        if (!active) return;
        setActive(false);
        document.body.style.cursor = "";
        document.body.style.userSelect = "";
        split.commit(split.value);
      }}
      onDoubleClick={split.reset}
      onKeyDown={(e) => {
        const dec = horizontal ? "ArrowLeft" : "ArrowUp";
        const inc = horizontal ? "ArrowRight" : "ArrowDown";
        if (e.key === dec) split.commit(split.value - KEY_STEP);
        else if (e.key === inc) split.commit(split.value + KEY_STEP);
        else if (e.key === "Home") split.commit(split.min);
        else if (e.key === "End") split.commit(split.max);
        else if (e.key === "Enter") split.reset();
        else return;
        e.preventDefault();
      }}
      className={cn(
        // Hit area wider than the visible 1px line; overlaps neighbours via
        // negative margins so it doesn't steal layout space.
        "group relative z-10 shrink-0 touch-none outline-none",
        horizontal ? "-mx-1 w-2 cursor-col-resize" : "-my-1 h-2 cursor-row-resize",
        className,
      )}
    >
      {/* the visible line */}
      <span
        className={cn(
          "absolute [transition:background-color_var(--dur-hover)_var(--ease-out)]",
          horizontal
            ? "inset-y-0 left-1/2 w-px -translate-x-1/2"
            : "inset-x-0 top-1/2 h-px -translate-y-1/2",
          active
            ? "bg-primary"
            : "bg-outline-subtle group-hover:bg-primary/60 group-focus-visible:bg-primary",
        )}
      />
      {/* grip */}
      <span
        className={cn(
          "absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border",
          "[transition:opacity_var(--dur-hover)_var(--ease-out),background-color_var(--dur-hover)_var(--ease-out),border-color_var(--dur-hover)_var(--ease-out)]",
          horizontal ? "h-8 w-1.5" : "h-1.5 w-8",
          active
            ? "border-primary bg-primary opacity-100"
            : "border-outline bg-surface-container-high opacity-70 group-hover:opacity-100 group-focus-visible:opacity-100",
        )}
      />
    </div>
  );
}
