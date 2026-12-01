"use client";

import * as React from "react";
import { Check, Bookmark } from "lucide-react";
import { cn } from "@/lib/utils";

/*
 * ToggleCheck — the DSA-tracker row's solved / revise checkbox.
 * Two independent booleans (see PROJECT.md §3).
 *
 * `intent="solved"` — green when checked, hollow circle when not.
 * `intent="revise"` — amber bookmark when checked, ghost bookmark otherwise.
 *
 * Optimistic: parent handles state. Press feedback is scale(0.9) so it
 * feels responsive at this small size.
 */
type Intent = "solved" | "revise";

export function ToggleCheck({
  intent,
  checked,
  onChange,
  label,
  disabled,
}: {
  intent: Intent;
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  disabled?: boolean;
}) {
  const solved = intent === "solved";
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        "grid h-6 w-6 place-items-center rounded-md border",
        "will-change-transform",
        "[transition:transform_var(--dur-press)_var(--ease-out),background-color_var(--dur-hover)_var(--ease-out),border-color_var(--dur-hover)_var(--ease-out)]",
        "active:scale-90 disabled:opacity-50 disabled:pointer-events-none",
        solved
          ? checked
            ? "border-difficulty-easy/60 bg-difficulty-easy-bg text-difficulty-easy"
            : "border-outline text-fg-muted hover:border-difficulty-easy/40 hover:text-difficulty-easy/70"
          : checked
            ? "border-warning/60 bg-warning/15 text-warning"
            : "border-outline text-fg-muted hover:border-warning/40 hover:text-warning/70",
      )}
    >
      {solved ? (
        <Check
          className={cn(
            "h-3.5 w-3.5 [transition:opacity_var(--dur-press)_var(--ease-out),transform_var(--dur-press)_var(--ease-out)]",
            checked ? "opacity-100 scale-100" : "opacity-0 scale-75",
          )}
          strokeWidth={3}
        />
      ) : (
        <Bookmark
          className={cn(
            "h-3.5 w-3.5 [transition:opacity_var(--dur-press)_var(--ease-out),transform_var(--dur-press)_var(--ease-out)]",
            checked ? "opacity-100 scale-100 fill-current" : "opacity-40",
          )}
          strokeWidth={1.5}
        />
      )}
    </button>
  );
}
