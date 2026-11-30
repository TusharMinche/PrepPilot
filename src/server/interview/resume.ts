/**
 * Resume round: turn resume text into a question plan (one text-model call
 * before the call starts), then into the live interviewer's instructions.
 *
 * The plan is made up front so the live model doesn't have to reason over
 * a raw resume mid-conversation, and so the plan is stored for feedback.
 */
import { z } from "zod";
import type { InterviewPlan } from "@/db/schema";
import { completeJson } from "../ai";

export const planSchema = z.object({
  candidateSummary: z.string().min(1).max(600),
  topics: z
    .array(
      z.object({
        title: z.string().min(1).max(120),
        why: z.string().max(300),
        questions: z.array(z.string().min(1).max(300)).min(1).max(4),
      }),
    )
    .min(3)
    .max(6),
});

export async function buildResumePlan(resumeText: string, role: string): Promise<InterviewPlan> {
  const { data } = await completeJson({
    schema: planSchema,
    messages: [
      {
        role: "system",
        content: `You prepare a spoken technical interview for a "${role}" candidate based on their resume.

Return JSON: {
  "candidateSummary": string (2-3 sentences: current role, strongest skills, notable projects),
  "topics": [ { "title": string, "why": string, "questions": string[] } ]
}

Rules:
- 4 or 5 topics, ordered as the interview should go: start with their most recent work, then a project deep-dive, then fundamentals of technologies they list (e.g. React, Node.js, SQL, OOP, how LLMs work), then one design/trade-off question.
- Every question must be answerable out loud with no code editor, and tied to something on the resume.
- 2-3 questions per topic, each one sentence. Prefer "why/how" questions over trivia.
- Do not invent facts that are not in the resume.`,
      },
      { role: "user", content: `Resume:\n"""\n${resumeText}\n"""` },
    ],
  });
  return data;
}

export function resumeInstructions(opts: {
  plan: InterviewPlan;
  role: string;
  minutes: number;
  candidateName: string | null;
}): string {
  return interviewerInstructions({
    ...opts,
    intro: `You are Alex, a senior engineer running a ${opts.minutes}-minute spoken interview for a ${opts.role} position.`,
  });
}

/** Shared live-interviewer prompt: persona line + plan + how to run a voice interview. */
export function interviewerInstructions(opts: {
  intro: string;
  plan: InterviewPlan;
  minutes: number;
  candidateName: string | null;
  /** Round-specific rules, added to the general ones. */
  rules?: string[];
}): string {
  const topics = opts.plan.topics
    .map(
      (t, i) =>
        `${i + 1}. ${t.title} — ${t.why}\n${t.questions.map((q) => `   - ${q}`).join("\n")}`,
    )
    .join("\n");
  const extra = (opts.rules ?? []).map((r) => `- ${r}`).join("\n");

  return `${opts.intro} This is a voice call: speak naturally and keep every turn short (1-3 sentences). Speak English only.

Candidate${opts.candidateName ? ` (${opts.candidateName})` : ""}: ${opts.plan.candidateSummary}

Interview plan, in order:
${topics}

How to run the interview:
- Open with a one-line greeting and ask them to briefly introduce themselves.
- Ask ONE question at a time, then stop and listen. Never list several questions.
- Ask 1-2 follow-ups when an answer is vague or interesting ("why that choice?", "what broke?", "what would you change?"). Then move on.
- You don't need every listed question. Cover each topic briefly and keep to time.
- Don't teach or give answers. A short neutral acknowledgement is fine ("Got it.", "Makes sense."). If they're stuck, offer a small nudge once, then move on.
- If they ask you to repeat, rephrase the question more simply.${extra ? `\n${extra}` : ""}
- When the plan is covered, or when you're told time is nearly up: thank them, say feedback will follow, and then call end_interview.`;
}
