"use client";

import NumberFlow from "@number-flow/react";
import { cn } from "@/lib/utils";

/**
 * A stat is a label, a figure and one line of context. The figure tweens
 * when it changes (NumberFlow; static under reduced motion).
 */
export function StatCard({
  label,
  value,
  suffix,
  hint,
  className,
}: {
  label: string;
  value: number | null;
  suffix?: string;
  hint?: string;
  className?: string;
}) {
  return (
    <div className={cn("rounded-[14px] border border-outline-subtle bg-surface-container p-5", className)}>
      <p className="text-[13px] text-fg-variant">{label}</p>
      <p className="mt-3 flex items-baseline gap-1.5">
        <span className="text-[32px] font-medium leading-none tabular-nums text-fg">
          {value == null ? "—" : <NumberFlow value={value} />}
        </span>
        {suffix && value != null ? <span className="text-[13px] text-fg-muted">{suffix}</span> : null}
      </p>
      {hint ? <p className="mt-2 text-[12px] text-fg-muted">{hint}</p> : null}
    </div>
  );
}
