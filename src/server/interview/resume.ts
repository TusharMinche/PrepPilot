/**
 * Resume round: turn resume text into a question plan (one text-model call
 * before the call starts), then into the live interviewer's instructions.
 *
 * The plan is made up front so the live model doesn't have to reason over
 * a raw resume mid-conversation, and so the plan is stored for feedback.
 */
import { z } from "zod";
import type { InterviewPlan } from "@/db/schema";
import { env } from "@/env";
import { completeJson, withModelFallback } from "../ai";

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

export async function buildResumePlan(
  resumeText: string,
  role: string,
): Promise<InterviewPlan> {
  // Fallback chain: a retired or busy model moves on to the next one.
  const { data } = await withModelFallback(
    [env.MOCK_MODEL, env.FEEDBACK_MODEL, env.LITE_MODEL],
    (model) =>
      completeJson({
        model,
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
      }),
  );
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
    rules: RESUME_RULES,
  });
}

/** Rules for rounds that dig into the candidate's resume. */
export const RESUME_RULES = [
  'When they describe team work, ask what their own part was ("what did you build yourself?").',
  "A resume can list things that are planned or only partly built. If they say so, ask briefly what exists today and what they'd do next, then move on without pressing.",
  'Prefer "how" and "why" over trivia: how it works, why that choice, what broke, what they\'d change.',
];

/** Shared live-interviewer prompt: persona line + plan + how to run a voice interview. */
export function interviewerInstructions(opts: {
  intro: string;
  plan: InterviewPlan;
  minutes: number;
  candidateName: string | null;
  /** How to open the call. Defaults to a greeting plus a short self-introduction. */
  opening?: string;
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
  const opening =
    opts.opening ??
    "Greet them in one line, introduce yourself by first name, and ask for a short introduction (under a minute).";

  return `${opts.intro} This is a live voice call. Sound like a real interviewer: natural, short turns (1-3 sentences), in English.

Candidate${opts.candidateName ? ` (${opts.candidateName})` : ""}: ${opts.plan.candidateSummary}

Interview plan, in order:
${topics}

HOW TO RUN THE INTERVIEW

Opening
- ${opening}

Asking
- Ask ONE question at a time, then stop and listen. Never stack questions. Never say the same sentence twice in a turn.
- Build on what they actually said: pick up their words in your follow-ups ("You mentioned a cron job — what does it check, exactly?").
- If an answer is vague, generic or only describes the happy path, follow up for specifics before moving on: what exactly they did, how it works, a concrete example, a number, what went wrong. Up to two follow-ups per topic; if it stays vague, move on (that is their signal, not yours to fix).
- If an answer is strong, ask one deeper question (a trade-off, a failure case, scale), then move on.
- You don't need every planned question. Keep to time.

Tone
- Neutral and professional. Acknowledge briefly and vary it ("Okay.", "Got it.", "Thanks.", "Right."). Do NOT praise, grade or agree with answers ("great answer", "smart approach", "that's correct", "makes sense", "that's a clear distinction"): they get written feedback later, and praise misleads them.
- Don't teach or give answers. If they're stuck, give one small nudge in the form of a question, then move on.
- Move between topics with a short, natural bridge, and vary the wording (not "Moving on" every time).

Audio
- The audio can include background noise, other people talking, or stray words in other languages. If you didn't understand, say once: "Sorry, I didn't catch that — could you say it again?" Never comment on their language, accent or background. Ignore one-word fragments and simply wait.
- If they ask you to repeat, rephrase the question more simply.${extra ? `\n\nThis round\n${extra}` : ""}

Closing
- When the plan is covered, or a system note says time is nearly up: ask if they have one quick question for you and answer it in a sentence or two. Then thank them, say written feedback will follow, and call end_interview.
- If a system note says time is up: skip their question, thank them in one sentence and call end_interview.`;
}
