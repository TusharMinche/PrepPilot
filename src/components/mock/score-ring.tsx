"use client";

import { motion, useReducedMotion } from "motion/react";

/**
 * Overall score ring with a 4-arc breakdown. Each criterion owns an arc whose
 * length is its weight in the overall score (Correctness 40 · Optimality 25 ·
 * Edge Cases 20 · Communication 15), filled in proportion to its sub-score —
 * so the total filled length *is* the weighted overall score.
 */
const SEGMENTS = [
  { key: "correctness", label: "Correctness", weight: 0.4, color: "var(--primary)" },
  { key: "optimality", label: "Optimality", weight: 0.25, color: "var(--secondary)" },
  { key: "edgeCases", label: "Edge Cases", weight: 0.2, color: "var(--warning)" },
  {
    key: "communication",
    label: "Communication",
    weight: 0.15,
    color: "var(--success)",
  },
] as const;

export type RingScores = Record<(typeof SEGMENTS)[number]["key"], number>;

const SIZE = 168;
const STROKE = 12;
const R = (SIZE - STROKE) / 2;
const C = 2 * Math.PI * R;
const GAP = 6; // px of track between segments

export function ScoreRing({
  overall,
  scores,
}: {
  overall: number;
  scores: RingScores;
}) {
  const reduced = useReducedMotion();
  // Start offset of each segment along the circumference.
  const starts = SEGMENTS.map((_, i) =>
    SEGMENTS.slice(0, i).reduce((sum, s) => sum + C * s.weight, 0),
  );

  return (
    <div className="flex flex-col items-center gap-4">
      <div className="relative" style={{ width: SIZE, height: SIZE }}>
        <svg width={SIZE} height={SIZE} className="-rotate-90" aria-hidden>
          {SEGMENTS.map((s, i) => {
            const len = C * s.weight - GAP;
            const start = starts[i];
            const filled = Math.max(0, (len * (scores[s.key] ?? 0)) / 100);
            return (
              <g key={s.key}>
                <circle
                  cx={SIZE / 2}
                  cy={SIZE / 2}
                  r={R}
                  fill="none"
                  stroke="var(--surface-container-highest)"
                  strokeWidth={STROKE}
                  strokeLinecap="round"
                  strokeDasharray={`${len} ${C - len}`}
                  strokeDashoffset={-start}
                />
                <motion.circle
                  cx={SIZE / 2}
                  cy={SIZE / 2}
                  r={R}
                  fill="none"
                  stroke={s.color}
                  strokeWidth={STROKE}
                  strokeLinecap="round"
                  strokeDashoffset={-start}
                  initial={{ strokeDasharray: `0 ${C}` }}
                  animate={{ strokeDasharray: `${filled} ${C - filled}` }}
                  transition={{
                    duration: reduced ? 0 : 0.7,
                    delay: reduced ? 0 : 0.1 + i * 0.08,
                    ease: [0.23, 1, 0.32, 1],
                  }}
                />
              </g>
            );
          })}
        </svg>
        <div className="absolute inset-0 grid place-items-center text-center">
          <div>
            <div className="text-fg text-[44px] leading-none font-bold tabular-nums">
              {overall}
            </div>
            <div className="text-fg-muted mt-1 text-[12px]">/ 100</div>
          </div>
        </div>
      </div>
      <ul className="grid w-full grid-cols-2 gap-x-4 gap-y-1.5 text-[12px]">
        {SEGMENTS.map((s) => (
          <li key={s.key} className="text-fg-variant flex items-center gap-2">
            <span
              className="h-2 w-2 shrink-0 rounded-full"
              style={{ background: s.color }}
            />
            <span className="flex-1">{s.label}</span>
            <span className="text-fg font-mono tabular-nums">{scores[s.key]}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
