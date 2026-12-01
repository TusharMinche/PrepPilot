/**
 * Company interview rounds. Research maps each company's real loop onto
 * these kinds; each kind has its own room and feedback criteria.
 * Safe to import on the client.
 */
import type { InterviewConfig } from "@/db/schema";

export const ROUND_KINDS = ["dsa", "lld", "hld", "technical", "behavioral"] as const;
export type RoundKind = (typeof ROUND_KINDS)[number];

export const ROUND_META: Record<RoundKind, { label: string; short: string; live: boolean; blurb: string }> = {
  dsa: {
    label: "DSA",
    short: "DSA",
    live: true,
    blurb: "Coding problems from the company's most-asked topics.",
  },
  lld: {
    label: "Low-level design",
    short: "LLD",
    live: true,
    blurb: "Design classes and interfaces for a real system.",
  },
  hld: {
    label: "System design",
    short: "HLD",
    live: false,
    blurb: "Design a large-scale system end to end.",
  },
  technical: {
    label: "Projects & fundamentals",
    short: "Technical",
    live: true,
    blurb: "Your projects plus the CS and role fundamentals they ask about.",
  },
  behavioral: {
    label: "Behavioural",
    short: "Behavioural",
    live: true,
    blurb: "Past-experience questions in the company's style.",
  },
};

/** Display order on the company page. */
export const ROUND_ORDER: RoundKind[] = ["dsa", "lld", "hld", "technical", "behavioral"];

/** Rounds that use the coding room (problem + editor) instead of the voice-only room. */
export function isCodingRound(config: { type: InterviewConfig["type"]; round?: RoundKind }): boolean {
  return config.type === "dsa" || (config.type === "company" && (config.round === "dsa" || config.round === "lld"));
}
