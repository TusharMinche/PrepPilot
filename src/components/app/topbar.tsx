"use client";

import { useTheme } from "next-themes";
import { AnimatePresence, motion } from "motion/react";
import { Bell, Moon, Play, Search, Sun } from "lucide-react";
import Link from "next/link";
import { Button, buttonVariants } from "@/components/ui/button";

/*
 * Topbar — floating chrome as a material.
 * - `.glass` class applies backdrop-filter blur; the media query in
 *   globals.css falls back to solid when prefers-reduced-transparency.
 * - Theme toggle icon crossfades with a small rotate. Fast (<200ms) so it
 *   doesn't feel sluggish since users toggle often.
 */
export function Topbar({ title }: { title?: string }) {
  const { theme, setTheme } = useTheme();
  const isDark = theme !== "light";

  return (
    <header className="glass sticky top-0 z-20 flex h-14 items-center gap-4 border-b border-outline-subtle bg-[color-mix(in_oklab,var(--surface)_72%,transparent)] px-5 backdrop-blur-xl backdrop-saturate-150">
      <div className="flex flex-1 items-center gap-4">
        {title ? (
          <span className="text-[14px] font-medium text-fg-variant">{title}</span>
        ) : null}
      </div>

      {/* Search */}
      <label className="group flex w-[420px] items-center gap-2 rounded-md border border-outline-subtle bg-surface-container-low/60 px-3 py-1.5 text-fg-muted [transition:border-color_var(--dur-hover)_var(--ease-out),background-color_var(--dur-hover)_var(--ease-out)] hover:border-outline focus-within:border-outline focus-within:bg-surface-container-low">
        <Search className="h-4 w-4" strokeWidth={1.75} />
        <input
          type="text"
          placeholder="Search problems, topics…"
          className="flex-1 bg-transparent text-[13px] text-fg placeholder:text-fg-muted focus:outline-none"
        />
        <span className="rounded border border-outline-subtle bg-surface-container px-1.5 py-0.5 font-mono text-[10px] text-fg-muted">
          ⌘K
        </span>
      </label>

      <div className="flex items-center gap-1.5">
        <Button variant="ghost" size="icon" aria-label="Notifications" className="relative">
          <Bell className="h-4 w-4" strokeWidth={1.75} />
          <span className="absolute right-2 top-2 h-1.5 w-1.5 rounded-full bg-primary" />
        </Button>

        {/* Theme toggle — sun/moon crossfade with a small rotate */}
        <Button
          variant="ghost"
          size="icon"
          aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
          onClick={() => setTheme(isDark ? "light" : "dark")}
        >
          <div className="relative h-4 w-4">
            <AnimatePresence initial={false} mode="wait">
              <motion.span
                key={isDark ? "sun" : "moon"}
                initial={{ opacity: 0, rotate: -45, scale: 0.85 }}
                animate={{ opacity: 1, rotate: 0, scale: 1 }}
                exit={{ opacity: 0, rotate: 45, scale: 0.85 }}
                transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
                className="absolute inset-0 grid place-items-center"
              >
                {isDark ? (
                  <Sun className="h-4 w-4" strokeWidth={1.75} />
                ) : (
                  <Moon className="h-4 w-4" strokeWidth={1.75} />
                )}
              </motion.span>
            </AnimatePresence>
          </div>
        </Button>

        <Link href="/mock" className={buttonVariants({ size: "md", className: "ml-1" })}>
          <Play className="h-3.5 w-3.5" strokeWidth={2} />
          Start mock
        </Link>
      </div>
    </header>
  );
}
