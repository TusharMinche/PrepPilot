/**
 * Company readiness: how prepared the candidate is for one company's loop,
 * from the latest score in each round that company runs.
 *
 * - Every live round the company runs counts equally; a round not taken
 *   yet counts as 0, so "ready" means covering the loop, not acing one round.
 * - The weakest area is the lowest criterion across the latest reports.
 * - The next round is the first one not taken, else the lowest below 70.
 *
 * Pure and client-safe: the server computes it, pages only display it.
 */
import { ROUND_META, ROUND_ORDER, type RoundKind } from "./rounds";

export type ReadinessAttempt = {
  round: RoundKind;
  status: string;
  score: number | null;
  createdAt: Date | string;
  criteria?: Array<{ name: string; score: number }> | null;
};

export type Readiness = {
  score: number; // 0-100
  band: "Not started" | "Early days" | "Getting there" | "Nearly ready" | "Ready";
  taken: number;
  total: number;
  /** attempted: finished at least once, even if it was too short to score */
  rounds: Array<{ kind: RoundKind; score: number | null; attempted: boolean }>;
  weakest: { criterion: string; score: number; round: RoundKind } | null;
  next: { kind: RoundKind; reason: "not-taken" | "no-score" | "lowest" } | null;
};

/** The rounds a company runs, as shown on its page: the ones research found plus the two every loop has. */
export function companyRounds(researchKinds: RoundKind[], hasDsa: boolean): RoundKind[] {
  return ROUND_ORDER.filter(
    (k) => researchKinds.includes(k) || k === "technical" || k === "behavioral" || (k === "dsa" && hasDsa),
  );
}

export const READY_AT = 70;

export function computeReadiness(kinds: RoundKind[], attempts: ReadinessAttempt[]): Readiness {
  const counted = kinds.filter((k) => ROUND_META[k].live);
  const byTime = [...attempts].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  const latest = new Map<RoundKind, ReadinessAttempt>();
  for (const a of byTime) {
    if (a.status === "completed" && a.score != null && !latest.has(a.round)) latest.set(a.round, a);
  }

  const attempted = new Set(byTime.filter((a) => a.status === "completed").map((a) => a.round));
  const rounds = counted.map((kind) => ({
    kind,
    score: latest.get(kind)?.score ?? null,
    attempted: attempted.has(kind),
  }));
  const taken = rounds.filter((r) => r.score != null).length;
  const score = counted.length
    ? Math.round(rounds.reduce((n, r) => n + (r.score ?? 0), 0) / counted.length)
    : 0;

  let weakest: Readiness["weakest"] = null;
  for (const kind of counted) {
    for (const c of latest.get(kind)?.criteria ?? []) {
      if (!weakest || c.score < weakest.score) weakest = { criterion: c.name, score: c.score, round: kind };
    }
  }

  // Rounds never finished come first, then ones finished without a score.
  const untaken = rounds.find((r) => r.score == null && !r.attempted) ?? rounds.find((r) => r.score == null);
  const lowest = rounds
    .filter((r) => r.score != null && r.score < READY_AT)
    .sort((a, b) => (a.score ?? 0) - (b.score ?? 0))[0];
  const next: Readiness["next"] = untaken
    ? { kind: untaken.kind, reason: untaken.attempted ? "no-score" : "not-taken" }
    : lowest
      ? { kind: lowest.kind, reason: "lowest" }
      : null;

  const band: Readiness["band"] =
    taken === 0
      ? "Not started"
      : score >= 85
        ? "Ready"
        : score >= READY_AT
          ? "Nearly ready"
          : score >= 40
            ? "Getting there"
            : "Early days";

  return { score, band, taken, total: counted.length, rounds, weakest, next };
}
