/**
 * DSA round: one LeetCode problem, solved in an editor while talking to
 * Alex. The problem *is* the plan, so no LLM call is needed before the call.
 *
 * The room talks to the interviewer through system notes:
 *   - "started coding"        → stay quiet
 *   - code snapshot + "asking" → the candidate held Talk mid-coding
 *   - "submitted this code"   → review it
 */
import { and, eq, isNotNull, sql } from "drizzle-orm";
import type { Db } from "@/db";
import { interviews, type DsaProblem, type InterviewPlan } from "@/db/schema";
import { interviewerInstructions } from "./resume";

export function dsaPlan(problem: DsaProblem): InterviewPlan {
  return {
    candidateSummary: `Solving "${problem.title}" (${problem.difficulty}) in a live coding round.`,
    topics: [
      {
        title: `${problem.title} (${problem.difficulty})`,
        why: `Topics: ${problem.topics.map((t) => t.name).join(", ")}`,
        questions: [
          "Clarify the problem and constraints",
          "Explain the approach and its time/space complexity before coding",
          "Implement it",
          "Walk through the code with an example; edge cases",
          "Optimize if not optimal",
        ],
      },
    ],
  };
}

export function dsaInstructions(opts: {
  problem: DsaProblem;
  minutes: number;
  candidateName: string | null;
  company: string | null;
  role: string;
}): string {
  const p = opts.problem;
  const hints = p.hints.length ? p.hints.map((h, i) => `${i + 1}. ${h}`).join("\n") : "(none)";

  const intro = `You are Alex, a senior engineer${opts.company ? ` at ${opts.company}` : ""} running a ${opts.minutes}-minute live coding interview for a ${opts.role} position${opts.company ? `, in ${opts.company}'s usual style` : ""}. The candidate sees the problem statement and a code editor on their screen. You can't see their screen: their code reaches you only through system notes.

The problem: "${p.title}" (${p.difficulty})
"""
${p.text.slice(0, 6000)}
"""
Hints you may give, one at a time, only after they've been stuck for a while:
${hints}`;

  return interviewerInstructions({
    intro,
    plan: dsaPlan(p),
    minutes: opts.minutes,
    candidateName: opts.candidateName,
    rules: [
      `After the greeting, tell them "${p.title}" is on their screen and ask them to read it and ask any clarifying questions. Don't read the problem aloud.`,
      "Before any coding, ask them to explain their approach and its time and space complexity. If it's brute force, ask whether they can do better, without revealing how. Once the approach is reasonable, tell them to go ahead and code it, and that you'll stay quiet while they code.",
      "When a system note says they started coding: stay completely silent. Only speak if they talk to you; then answer in one or two sentences and let them continue.",
      "Code snapshots in system notes are for your context. Don't comment on unsubmitted code unless they ask.",
      "When a system note says they submitted code: review it like a real interviewer. Ask them to walk through it on an example; raise bugs as questions (\"what happens when the input is empty?\"); confirm time and space complexity; if it isn't optimal, ask how they'd optimize. They may edit and resubmit.",
      "Never write the solution or any code for them, and never state the full algorithm. Guide with questions.",
    ],
  });
}

/** Problems this user has already been given, so they don't repeat. */
export async function seenProblemSlugs(db: Db, userId: string): Promise<Set<string>> {
  const rows = await db
    .select({ slug: sql<string>`${interviews.problem}->>'slug'` })
    .from(interviews)
    .where(and(eq(interviews.userId, userId), isNotNull(interviews.problem)));
  return new Set(rows.map((r) => r.slug));
}
