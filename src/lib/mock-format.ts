/**
 * Client-safe display helpers for mock interviews (lobby, live room,
 * feedback, history). Pure functions only.
 */

const ROLE_LABEL: Record<string, string> = {
  sde1: "SDE-1",
  sde2: "SDE-2",
  senior: "Senior",
};

export function roleLabel(role: string | null | undefined): string {
  return (role && ROLE_LABEL[role]) || "SDE";
}

/** Canonical topic slug → chip label: "two-pointer" → "Two Pointer". */
export function topicDisplayName(slug: string): string {
  if (slug === "dp") return "Dynamic Programming";
  if (slug === "bst") return "Binary Search Tree";
  return slug
    .split("-")
    .map((w) => (w[0]?.toUpperCase() ?? "") + w.slice(1))
    .join(" ");
}

/** "Amazon · SDE-2" or "Progress mock · Graph". */
export function mockTitle(m: {
  mode: "company" | "progress";
  companyName?: string | null;
  role?: string | null;
  topic?: string | null;
}): string {
  if (m.mode === "company") {
    return `${m.companyName ?? "Company"} · ${roleLabel(m.role)}`;
  }
  return m.topic ? `Progress mock · ${topicDisplayName(m.topic)}` : "Progress mock";
}

/** mm:ss, or h:mm:ss past an hour. */
export function formatClock(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const mm = String(m).padStart(h ? 2 : 2, "0");
  const ss = String(sec).padStart(2, "0");
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

export function durationLabel(start: Date | null, end: Date | null): string {
  if (!start || !end) return "—";
  const min = Math.max(1, Math.round((end.getTime() - start.getTime()) / 60_000));
  return `${min} min`;
}

/** Score → token-backed text colour class. */
export function scoreTone(score: number | null | undefined): string {
  if (score == null) return "text-fg-muted";
  if (score >= 75) return "text-success";
  if (score >= 55) return "text-warning";
  return "text-danger";
}

export function verdictTone(verdict: string | null | undefined): {
  text: string;
  bg: string;
  border: string;
} {
  const v = (verdict ?? "").toLowerCase();
  if (v.startsWith("likely"))
    return { text: "text-success", bg: "bg-success/10", border: "border-success/30" };
  if (v.startsWith("borderline"))
    return { text: "text-warning", bg: "bg-warning/10", border: "border-warning/30" };
  return { text: "text-danger", bg: "bg-danger/10", border: "border-danger/30" };
}
