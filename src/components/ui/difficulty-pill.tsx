import { cn } from "@/lib/utils";

type Difficulty = "easy" | "medium" | "hard";

const styles: Record<Difficulty, string> = {
  easy: "bg-difficulty-easy-bg text-difficulty-easy border-difficulty-easy/25",
  medium:
    "bg-difficulty-medium-bg text-difficulty-medium border-difficulty-medium/25",
  hard: "bg-difficulty-hard-bg text-difficulty-hard border-difficulty-hard/25",
};

const labels: Record<Difficulty, string> = {
  easy: "Easy",
  medium: "Medium",
  hard: "Hard",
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
        "inline-flex items-center rounded-[6px] border px-2 py-0.5 text-[12px] leading-4",
        styles[difficulty],
        className,
      )}
    >
      {labels[difficulty]}
    </span>
  );
}
