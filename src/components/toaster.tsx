"use client";

import { useTheme } from "next-themes";
import { Toaster as SonnerToaster } from "sonner";

/*
 * Sonner Toaster — reads the current theme from next-themes so the toast
 * chrome matches the app's theme (rather than a hardcoded "dark").
 */
export function Toaster() {
  const { resolvedTheme } = useTheme();
  return (
    <SonnerToaster
      theme={resolvedTheme === "light" ? "light" : "dark"}
      position="bottom-right"
      richColors
      closeButton
      toastOptions={{
        classNames: {
          toast:
            "!bg-[var(--surface-container-high)] !border !border-[var(--outline-subtle)] !text-[var(--on-surface)]",
        },
      }}
    />
  );
}
