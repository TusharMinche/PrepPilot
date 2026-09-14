"use client";

import * as React from "react";
import { Switch as BaseSwitch } from "@base-ui-components/react/switch";
import { cn } from "@/lib/utils";

/*
 * Toggle switch — base-ui primitive with Emil-style press feedback + focus
 * ring. Used in the notification settings rows. Small and reusable.
 */
export function Switch({
  checked,
  onCheckedChange,
  disabled,
  className,
  "aria-label": ariaLabel,
}: {
  checked: boolean;
  onCheckedChange: (next: boolean) => void;
  disabled?: boolean;
  className?: string;
  "aria-label"?: string;
}) {
  return (
    <BaseSwitch.Root
      checked={checked}
      onCheckedChange={onCheckedChange}
      disabled={disabled}
      aria-label={ariaLabel}
      className={cn(
        "relative h-5 w-9 shrink-0 cursor-pointer rounded-full border border-outline-subtle bg-surface-container-low",
        "[transition:background-color_var(--dur-hover)_var(--ease-out),border-color_var(--dur-hover)_var(--ease-out)]",
        "data-[checked]:border-primary data-[checked]:bg-primary",
        "disabled:cursor-not-allowed disabled:opacity-50",
        "active:scale-[0.97] [transition:transform_var(--dur-press)_var(--ease-out)]",
        className,
      )}
    >
      <BaseSwitch.Thumb
        className={cn(
          "block h-3.5 w-3.5 translate-x-0.5 rounded-full bg-fg shadow-sm",
          "[transition:transform_var(--dur-hover)_var(--ease-out)]",
          "data-[checked]:translate-x-[18px] data-[checked]:bg-white",
        )}
      />
    </BaseSwitch.Root>
  );
}
