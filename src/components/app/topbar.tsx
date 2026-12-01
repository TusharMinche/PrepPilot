"use client";

import { useTheme } from "next-themes";
import { Moon, Play, Sun } from "lucide-react";
import Link from "next/link";
import { Button, buttonVariants } from "@/components/ui/button";

export function Topbar({ title }: { title?: string }) {
  const { theme, setTheme } = useTheme();
  const isDark = theme !== "light";

  return (
    <header className="sticky top-0 z-20 flex h-14 items-center gap-4 border-b border-outline-subtle bg-surface px-6">
      <div className="flex flex-1 items-center">
        {title ? <span className="text-[14px] text-fg-variant">{title}</span> : null}
      </div>
      <div className="flex items-center gap-2">
        <Button
          variant="ghost"
          size="icon"
          aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
          onClick={() => setTheme(isDark ? "light" : "dark")}
        >
          {isDark ? <Sun className="h-4 w-4" strokeWidth={1.5} /> : <Moon className="h-4 w-4" strokeWidth={1.5} />}
        </Button>
        <Link href="/practice" className={buttonVariants({ size: "md" })}>
          <Play className="h-3.5 w-3.5" strokeWidth={1.5} />
          Start practice
        </Link>
      </div>
    </header>
  );
}
