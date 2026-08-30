import { cn } from "@/lib/utils";

type Difficulty = "easy" | "medium" | "hard";

const styles: Record<Difficulty, string> = {
  easy: "bg-difficulty-easy-bg text-difficulty-easy border-difficulty-easy/40",
  medium:
    "bg-difficulty-medium-bg text-difficulty-medium border-difficulty-medium/40",
  hard: "bg-difficulty-hard-bg text-difficulty-hard border-difficulty-hard/40",
};

const labels: Record<Difficulty, string> = {
  easy: "EASY",
  medium: "MEDIUM",
  hard: "HARD",
};

export function DifficultyPill({
  difficulty,
  className,
}: {
  difficulty: Difficulty;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold tracking-[0.06em]",
        styles[difficulty],
        className,
      )}
    >
      {labels[difficulty]}
    </span>
  );
}
