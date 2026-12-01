import { cn } from "@/lib/utils";

/**
 * Wordmark with a small amber "on air" dot — the same dot that marks a
 * live call in the interview room.
 */
export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2 text-[16px] font-medium text-fg", className)}>
      <span aria-hidden className="h-2 w-2 rounded-full bg-primary" />
      PrepPilot
    </span>
  );
}
