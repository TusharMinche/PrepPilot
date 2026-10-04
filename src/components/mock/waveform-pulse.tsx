import { Mic, Volume2 } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * CSS-only activity indicator for the voice bar — five bars bouncing on the
 * compositor (transform only). Under prefers-reduced-motion the bars are
 * hidden and a static icon stands in, so state still reads without motion.
 */
export function WaveformPulse({
  mode,
  className,
}: {
  mode: "listening" | "speaking";
  className?: string;
}) {
  const Icon = mode === "listening" ? Mic : Volume2;
  const tone = mode === "listening" ? "bg-danger" : "bg-primary";
  return (
    <span className={cn("inline-flex h-4 items-center", className)} aria-hidden>
      <span className="flex h-4 items-center gap-[3px] motion-reduce:hidden">
        {[0, 1, 2, 3, 4].map((i) => (
          <span
            key={i}
            className={cn("h-full w-[3px] origin-center rounded-full", tone)}
            style={{
              animation: `voice-bar 900ms var(--ease-in-out) ${i * 110}ms infinite`,
            }}
          />
        ))}
      </span>
      <Icon
        className={cn(
          "hidden h-4 w-4 motion-reduce:block",
          mode === "listening" ? "text-danger" : "text-primary",
        )}
        strokeWidth={2}
      />
    </span>
  );
}
