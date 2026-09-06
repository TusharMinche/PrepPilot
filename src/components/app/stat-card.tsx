"use client";

import NumberFlow from "@number-flow/react";
import { cn } from "@/lib/utils";

/*
 * StatCard — a compact stat tile with an animated number.
 * NumberFlow animates digit rolls when `value` changes (see animation-vocabulary
 * skill: "Number tumble / odometer effect"). Falls back to a static render
 * when prefers-reduced-motion is set.
 *
 * `icon` is a pre-rendered React node (e.g. `<Flame className="h-4 w-4" />`).
 * A component reference can't cross the server→client boundary, so callers
 * pass the rendered element instead of the component.
 *
 * `accent="warning"` adds an amber left-border for urgency signalling.
 */
export function StatCard({
  icon,
  label,
  value,
  suffix,
  hint,
  accent,
  className,
}: {
  icon: React.ReactNode;
  label: string;
  value: number;
  suffix?: string;
  hint?: string;
  accent?: "warning" | "danger" | "primary";
  className?: string;
}) {
  const accentClass =
    accent === "warning"
      ? "border-l-2 border-l-warning/70"
      : accent === "danger"
        ? "border-l-2 border-l-danger/70"
        : accent === "primary"
          ? "border-l-2 border-l-primary/70"
          : "";

  return (
    <div
      className={cn(
        "group relative rounded-[14px] border border-outline-subtle bg-surface-container p-5",
        "[transition:transform_var(--dur-hover)_var(--ease-out),border-color_var(--dur-hover)_var(--ease-out),background-color_var(--dur-hover)_var(--ease-out)]",
        "hover:-translate-y-[1px] hover:border-outline hover:bg-surface-container-high",
        accentClass,
        className,
      )}
    >
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-fg-muted">
          {label}
        </span>
        <span className="text-fg-muted [transition:color_var(--dur-hover)_var(--ease-out)] group-hover:text-fg-variant">
          {icon}
        </span>
      </div>
      <div className="mt-3 flex items-baseline gap-1.5">
        <span className="text-4xl font-bold tabular-nums tracking-tight text-fg">
          <NumberFlow value={value} />
        </span>
        {suffix ? (
          <span className="text-[12px] text-fg-muted">{suffix}</span>
        ) : null}
      </div>
      {hint ? <p className="mt-1 text-[12px] text-fg-muted">{hint}</p> : null}
    </div>
  );
}
