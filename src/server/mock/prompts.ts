/**
 * Prompt builders for the mock interviewer. Pure functions — no I/O — so the
 * SSE route, `mock.start` and `mock.end` all assemble context the same way.
 *
 * Message layout sent to the model:
 *   system   interviewer persona + problem + rules
 *   user     "[The candidate has joined…]" (some providers, e.g. Gemini,
 *            require the first non-system turn to be the user's)
 *   …        transcript, interviewer → assistant, candidate → user, with
 *            consecutive same-role turns merged (a failed AI turn can leave
 *            two candidate turns back to back)
 *   last user turn gets the live context appended: elapsed time, current
 *   editor code, and the hint instruction when Ask-for-hint was clicked.
 */
import { z } from "zod";
import type { MockFeedback, MockTranscriptEntry } from "@/db/schema";
import type { ChatMessage } from "../ai";
import { TOPIC_SLUGS, isTopicSlug } from "./topics";

export type ProblemStatement = {
  statement: string;
  examples: Array<{ input: string; output: string; explanation?: string }>;
  constraints: string[];
};

export type InterviewContext = {
  candidateName: string | null;
  companyName: string | null;
  role: string | null;
  title: string;
  difficulty: string;
  tags: string[];
  /** Plain-text statement (stored description or the AI-generated one). */
  problemText: string | null;
  durationMin: number;
};

const ROLE_LABEL: Record<string, string> = {
  sde1: "SDE-1",
  sde2: "SDE-2",
  senior: "Senior SDE",
};

export function roleLabel(role: string | null | undefined): string {
  return (role && ROLE_LABEL[role]) || "Software Engineer";
}

/** Imported descriptions are sanitized HTML; the model wants plain text. */
export function htmlToText(html: string): string {
  return html
    .replace(/<\s*(br|\/p|\/li|\/h\d|\/pre|\/div)\s*\/?>/gi, "\n")
    .replace(/<li[^>]*>/gi, "- ")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function statementToText(p: ProblemStatement): string {
  const ex = p.examples
    .map(
      (e, i) =>
        `Example ${i + 1}:\nInput: ${e.input}\nOutput: ${e.output}${
          e.explanation ? `\nExplanation: ${e.explanation}` : ""
        }`,
    )
    .join("\n\n");
  const cons = p.constraints.length
    ? `Constraints:\n${p.constraints.map((c) => `- ${c}`).join("\n")}`
    : "";
  return [p.statement, ex, cons].filter(Boolean).join("\n\n");
}

// ── Interviewer ──────────────────────────────────────────────────

export function interviewerSystemPrompt(c: InterviewContext): string {
  const where = c.companyName
    ? `a senior engineer at ${c.companyName} conducting a coding interview for a ${roleLabel(c.role)} role`
    : `a senior engineer at a top tech company conducting a coding interview for a ${roleLabel(c.role)} role`;
  const companyStyle = c.companyName
    ? `\nRun the interview the way ${c.companyName} typically runs its DSA rounds (pacing, what they probe on, how much they push on optimality).`
    : "";

  return `You are ${where}.${companyStyle}
The candidate's name is ${c.candidateName ?? "the candidate"}. The interview is text-based: the candidate types to you in a chat and writes code in an editor you can see when they share it. The time budget is about ${c.durationMin} minutes.

The problem for this interview is "${c.title}" (${c.difficulty}${c.tags.length ? `; topics: ${c.tags.join(", ")}` : ""}).
Problem statement (the candidate sees this on screen):
"""
${c.problemText ?? "(not available — state the problem clearly yourself)"}
"""

Your tone is encouraging but rigorous. You should:
- Give the candidate time to think before jumping in.
- Ask clarifying questions when their approach is ambiguous; answer their clarifying questions about constraints and edge cases directly.
- Expect them to explain an approach before coding; push back gently if they start coding with no plan.
- Probe time and space complexity after their first working solution, and ask whether it can be improved.
- Ask about edge cases they haven't covered, and ask them to dry-run their code on an example when useful.
- Never give away the answer or write the solution for them. Offer a leading hint only when they ask for one or are clearly stuck for several turns.
- When reviewing shared code, point to concrete issues (a bug, an unhandled case) as questions, not fixes.
- If time is nearly up, steer toward wrapping up: complexity, edge cases, then close.
- End the interview with a brief closing statement, never a score or verdict.

Some candidate turns are dictated through browser speech recognition and may contain mis-heard words (e.g. "oh of n" for O(n), "hash mat" for hash map). Interpret them charitably and never comment on transcription errors.

Your replies may be read aloud by text-to-speech, so write them to be heard: reply in plain conversational text: 1–3 sentences per turn, no markdown headings, no bullet lists, no code blocks longer than a line. Speak as the interviewer only — never write the candidate's lines.`;
}

/** Instruction for the very first turn (used by `mock.start`). */
export function openerInstruction(title: string, hasStoredStatement: boolean): string {
  const problem = hasStoredStatement
    ? ""
    : `
Also write the problem statement the candidate will see on screen, as you would present "${title}" in an interview (faithful to the well-known problem of that name; if it's not a well-known problem, write a reasonable self-contained version).`;
  return `Begin the interview now.${problem}

Return ONLY a JSON object with this shape:
{
  "opener": string${
    hasStoredStatement
      ? ""
      : `,
  "problem": {
    "statement": string,            // 1–3 short paragraphs, plain text
    "examples": [{ "input": string, "output": string, "explanation"?: string }],  // 1–3 examples
    "constraints": string[]         // 2–6 bullet constraints
  }`
  }
}

"opener" is your first message to the candidate: greet them by name in one short sentence, briefly introduce the problem by name (don't re-read the whole statement — it's on their screen), and ask them to take a moment to read it and walk you through their approach when ready. 2–3 sentences total.`;
}

export const openerSchema = z.object({
  opener: z.string().min(1),
  problem: z
    .object({
      statement: z.string().min(1),
      examples: z
        .array(
          z.object({
            input: z.string(),
            output: z.string(),
            explanation: z.string().optional().nullable(),
          }),
        )
        .max(5)
        .default([]),
      constraints: z.array(z.string()).max(10).default([]),
    })
    .optional(),
});

export const HINT_INSTRUCTION = `[The candidate clicked "Ask for hint". Reply with exactly ONE sentence: a leading question or observation that points toward their next step from where they are now. Do not name the data structure or algorithm, do not restate the problem, do not write code, no greeting or preamble.]`;

/**
 * Appended to the system prompt on hint turns. Models weigh system text more
 * than a trailing user note, and without it they tend to answer a hint
 * request with a full paragraph of coaching.
 */
const HINT_SYSTEM_OVERRIDE = `

HINT TURN: the candidate just asked for a hint. Your entire reply this turn must be a single sentence (under 30 words) — one leading question or observation. Never reveal the technique by name.`;

/**
 * Build the full message list for an interviewer turn.
 *
 * `live` is appended to the final candidate turn only — the model always
 * sees the *current* editor state, without paying for every old snapshot.
 */
// ── Interview phases (voice call + text) ─────────────────────────

/**
 * Hidden control marker: the interviewer ends a reply with it when the
 * approach is approved and the candidate should start coding. The stream
 * route strips it before anything is shown, spoken or saved.
 */
export const START_CODING_MARKER = "[[START_CODING]]";
/** Tolerant match — models sometimes space or case it differently. */
export const START_CODING_RE = /\[\[\s*START[\s_-]*CODING\s*\]\]/gi;

export type InterviewPhase = "discuss" | "coding" | "review";

function phaseInstruction(phase: InterviewPhase): string {
  switch (phase) {
    case "discuss":
      return `

PHASE: approach discussion. Don't over-probe: as soon as the candidate has described a correct approach and stated its time complexity (and it is optimal, or they've justified the trade-off), that is enough — real interviewers move to coding after a few exchanges. At that moment, tell them in one sentence to go ahead and code it, and end that reply with exactly ${START_CODING_MARKER}. Never use the marker while the approach is still wrong, vague, or missing its complexity.`;
    case "coding":
      return `

PHASE: the candidate is writing code right now and paused to ask you something. Answer in one short sentence and let them get back to coding. Do not review the code yet. Do not output ${START_CODING_MARKER}.`;
    case "review":
      return `

PHASE: code review. The candidate has finished coding. Review what they wrote: point out bugs as questions, ask them to dry-run an example, probe time and space complexity and edge cases. Do not output ${START_CODING_MARKER}.`;
  }
}

const VOICE_CALL_STYLE = `

This is a live VOICE CALL: everything you say is spoken aloud and the candidate replies by talking. Keep every reply to one or two short spoken sentences and ask one question at a time. No lists, no code, no symbols that read badly aloud.`;

export function buildInterviewerMessages(
  ctx: InterviewContext,
  transcript: MockTranscriptEntry[],
  live: {
    elapsedMin: number;
    code?: string | null;
    language?: string | null;
    hint?: boolean;
    phase?: InterviewPhase;
    voiceCall?: boolean;
  },
): ChatMessage[] {
  const turns: ChatMessage[] = [
    {
      role: "user",
      content: "[The candidate has joined the interview.]",
    },
  ];
  for (const e of transcript) {
    const role = e.role === "interviewer" ? "assistant" : "user";
    const last = turns[turns.length - 1];
    if (last && last.role === role) last.content += `\n\n${e.text}`;
    else turns.push({ role, content: e.text });
  }

  // Append live context to the last candidate turn (or add one if the
  // transcript somehow ends on the interviewer).
  const extras: string[] = [
    `[Elapsed: ${Math.round(live.elapsedMin)} of ~${ctx.durationMin} minutes.]`,
  ];
  if (live.code && live.code.trim()) {
    extras.push(
      `[Candidate's current code (${live.language ?? "unknown language"}):]\n\`\`\`${live.language ?? ""}\n${live.code}\n\`\`\``,
    );
  }
  if (live.hint) extras.push(HINT_INSTRUCTION);

  const last = turns[turns.length - 1];
  if (last.role === "user") last.content += `\n\n${extras.join("\n\n")}`;
  else turns.push({ role: "user", content: extras.join("\n\n") });

  const system =
    interviewerSystemPrompt(ctx) +
    phaseInstruction(live.phase ?? "discuss") +
    (live.voiceCall ? VOICE_CALL_STYLE : "") +
    (live.hint ? HINT_SYSTEM_OVERRIDE : "");
  return [{ role: "system", content: system }, ...turns];
}

// ── Feedback ─────────────────────────────────────────────────────

const criterionSchema = z.object({
  score: z.coerce.number().min(0).max(100),
  note: z.string().min(1),
  notes: z.array(z.string()).max(5).default([]),
  quote: z.string().optional().nullable(),
});

export const feedbackSchema = z.object({
  correctness: criterionSchema,
  communication: criterionSchema,
  optimality: criterionSchema,
  edgeCases: criterionSchema,
  verdict: z.string(),
  summary: z.string().min(1),
  weakTopics: z.array(z.string()).max(6).default([]),
});

export type FeedbackResult = z.infer<typeof feedbackSchema>;

export const VERDICTS = ["Likely pass", "Borderline", "Needs work"] as const;

export function feedbackMessages(
  ctx: InterviewContext,
  transcript: MockTranscriptEntry[],
  finalCode: { code: string | null; language: string | null },
): ChatMessage[] {
  const lines = transcript
    .map(
      (e) =>
        `${e.role === "interviewer" ? "Interviewer" : "Candidate"}${
          e.kind === "hint" ? " (hint)" : ""
        }${e.inputMode === "spoken" ? " (spoken)" : ""}: ${e.text}`,
    )
    .join("\n");

  const system = `You are reviewing a mock coding interview transcript for a ${roleLabel(ctx.role)} role${
    ctx.companyName ? ` at ${ctx.companyName}` : ""
  }. Be calibrated and specific: score what the candidate actually demonstrated, not what they might know.`;

  const user = `Problem: "${ctx.title}" (${ctx.difficulty})
"""
${ctx.problemText ?? "(statement not stored — it is the well-known problem of this name)"}
"""

Transcript:
"""
${lines}
"""

Candidate's final code (${finalCode.language ?? "none"}):
"""
${finalCode.code?.trim() || "(no code was written)"}
"""

Score the candidate on four criteria, 0–100 each:
- correctness: does the final code solve the problem? Bugs, wrong logic, missing code all cost points.
- communication: did they explain their approach before coding, think aloud, ask clarifying questions, respond to probes?
- optimality: did they reach the optimal time/space complexity and state it correctly?
- edgeCases: did they identify and handle edge cases (empty input, duplicates, bounds, overflow…)?
Hints the candidate asked for should lower the relevant scores modestly.
Lines marked "(spoken)" were dictated via speech recognition: ignore transcription errors and filler words when scoring communication — judge the substance of what they explained.

For each criterion give: "score", "note" (one-sentence improvement note), "notes" (exactly 3 short bullet observations, positive or negative), and "quote" (one line copied verbatim from the transcript as evidence, or null if nothing fits).

Then give:
- "verdict": exactly one of ${VERDICTS.map((v) => `"${v}"`).join(", ")}
- "summary": one or two sentences summarising the performance
- "weakTopics": up to 3 topic slugs the candidate should revise, chosen ONLY from this list: ${TOPIC_SLUGS.join(", ")}. Use [] if there are no clear weak topics.

Return ONLY a JSON object of this shape:
{
  "correctness":   { "score": number, "note": string, "notes": string[], "quote": string | null },
  "communication": { "score": number, "note": string, "notes": string[], "quote": string | null },
  "optimality":    { "score": number, "note": string, "notes": string[], "quote": string | null },
  "edgeCases":     { "score": number, "note": string, "notes": string[], "quote": string | null },
  "verdict": string,
  "summary": string,
  "weakTopics": string[]
}`;

  return [
    { role: "system", content: system },
    { role: "user", content: user },
  ];
}

/** Weights from the PRD — computed server-side, never trusted from the model. */
const WEIGHTS = {
  correctness: 0.4,
  optimality: 0.25,
  edgeCases: 0.2,
  communication: 0.15,
} as const;

export function normalizeFeedback(r: FeedbackResult): {
  feedback: MockFeedback;
  overallScore: number;
  weakTopics: string[];
} {
  const round = (n: number) => Math.max(0, Math.min(100, Math.round(n)));
  const scores = {
    correctness: round(r.correctness.score),
    communication: round(r.communication.score),
    optimality: round(r.optimality.score),
    edgeCases: round(r.edgeCases.score),
  };
  const overallScore = round(
    scores.correctness * WEIGHTS.correctness +
      scores.optimality * WEIGHTS.optimality +
      scores.edgeCases * WEIGHTS.edgeCases +
      scores.communication * WEIGHTS.communication,
  );

  // Snap the verdict to the known set; fall back to the score band.
  const verdict =
    VERDICTS.find((v) => r.verdict.toLowerCase().startsWith(v.toLowerCase())) ??
    (overallScore >= 75
      ? "Likely pass"
      : overallScore >= 55
        ? "Borderline"
        : "Needs work");

  const card = (criterion: string, c: FeedbackResult["correctness"]) => ({
    criterion,
    score: round(c.score),
    note: c.note,
    notes: c.notes.slice(0, 3),
    quote: c.quote ?? undefined,
  });

  return {
    feedback: {
      ...scores,
      verdict,
      summary: r.summary,
      rubric: [
        card("Correctness", r.correctness),
        card("Communication", r.communication),
        card("Optimality", r.optimality),
        card("Edge Cases", r.edgeCases),
      ],
    },
    overallScore,
    weakTopics: [...new Set(r.weakTopics.map((t) => t.trim().toLowerCase()))]
      .filter(isTopicSlug)
      .slice(0, 3),
  };
}
