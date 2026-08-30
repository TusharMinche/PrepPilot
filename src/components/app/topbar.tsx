"use client";

import { useTheme } from "next-themes";
import { Bell, Moon, Play, Search, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";

export function Topbar({ title }: { title?: string }) {
  const { theme, setTheme } = useTheme();

  return (
    <header className="flex h-14 items-center gap-4 border-b border-outline-subtle bg-surface px-5">
      <div className="flex-1 flex items-center gap-4">
        {title ? (
          <span className="text-[14px] font-medium text-fg-variant">{title}</span>
        ) : null}
      </div>

      <div className="flex items-center gap-2 rounded-md border border-outline-subtle bg-surface-container-low px-3 py-1.5 w-[420px] text-fg-muted">
        <Search className="h-4 w-4" strokeWidth={1.75} />
        <input
          type="text"
          placeholder="Search problems, topics…"
          className="flex-1 bg-transparent text-[13px] text-fg placeholder:text-fg-muted focus:outline-none"
        />
        <span className="font-mono text-[10px] text-fg-muted">⌘K</span>
      </div>

      <div className="flex items-center gap-1.5">
        <Button
          variant="ghost"
          size="icon"
          aria-label="Notifications"
          className="relative"
        >
          <Bell className="h-4 w-4" strokeWidth={1.75} />
          <span className="absolute top-2 right-2 h-1.5 w-1.5 rounded-full bg-primary" />
        </Button>

        <Button
          variant="ghost"
          size="icon"
          aria-label="Toggle theme"
          onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
        >
          {theme === "dark" ? (
            <Sun className="h-4 w-4" strokeWidth={1.75} />
          ) : (
            <Moon className="h-4 w-4" strokeWidth={1.75} />
          )}
        </Button>

        <Button size="md" className="ml-1">
          <Play className="h-3.5 w-3.5" strokeWidth={2} />
          Start mock
        </Button>
      </div>
    </header>
  );
}
