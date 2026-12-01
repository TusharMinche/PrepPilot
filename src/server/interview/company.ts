/**
 * Company rounds that run in the live voice room (technical, behavioural).
 * The plan is built from the company research — the questions candidates
 * actually reported — plus the resume when the prep has one.
 */
import type { CompanyResearchData, InterviewPlan } from "@/db/schema";
import { env } from "@/env";
import { ROUND_META, type RoundKind } from "@/lib/rounds";
import { completeJson, withModelFallback } from "../ai";
import { RESUME_RULES, interviewerInstructions, planSchema } from "./resume";

type PlanInput = {
  round: RoundKind;
  company: string;
  role: string;
  experience: string;
  research: CompanyResearchData;
  resumeText: string | null;
};

export async function buildCompanyPlan(input: PlanInput): Promise<InterviewPlan> {
  const { round, company, role, experience, research: r } = input;
  const reported = (qs: Array<{ question: string; source: string; topic?: string }>) =>
    qs.length
      ? qs.map((q) => `- ${q.topic ? `[${q.topic}] ` : ""}${q.question} (${q.source})`).join("\n")
      : "(none found)";

  const roundBrief =
    round === "behavioral"
      ? `ROUND: Behavioural.
Framework they assess: ${r.behavioral.framework ?? "not specified"}.
Themes: ${r.behavioral.themes.join("; ") || "(none listed)"}.
Questions candidates reported:
${reported(r.behavioral.questions)}

Rules:
- 4-5 topics, each one value/theme from the framework, with 1-2 questions. Prefer the reported questions (cleaned up); add your own only to fill gaps, in the same style.
- Questions ask for one specific past situation ("Tell me about a time…").
${input.resumeText ? "- Where it fits, point a question at something on their resume (a project, a team, a deadline)." : ""}`
      : `ROUND: Projects & fundamentals (technical, spoken — no code editor).
Fundamentals they ask about: ${r.fundamentals.join(", ") || "(none listed)"}.
Questions candidates reported:
${reported(r.technicalQuestions)}

Rules:
- 4-5 topics. ${
          input.resumeText
            ? "Start with a deep-dive on their most relevant resume project (design choices, trade-offs, what broke), then fundamentals."
            : "Start with \"walk me through a project you're proud of\" and its design choices, then fundamentals."
        }
- Fundamentals topics should use the reported questions where possible (cleaned up), matched to a ${experience} candidate. Add your own only to fill gaps.
- End with one practical scenario question (debugging, scaling or a trade-off) relevant to ${role}.
- Every question must be answerable out loud, without writing code.`;

  const { data } = await withModelFallback([env.MOCK_MODEL, env.FEEDBACK_MODEL, env.LITE_MODEL], (model) =>
    completeJson({
      model,
      schema: planSchema,
      messages: [
        {
          role: "system",
          content: `You prepare one round of a spoken ${company} interview for a "${role}" candidate (experience: ${experience}).

Company process: ${r.overview}

${roundBrief}

Return JSON: {
  "candidateSummary": string (2-3 sentences about the candidate${input.resumeText ? " from their resume" : "; without a resume, just say what level and role they're interviewing for"}),
  "topics": [ { "title": string, "why": string (why ${company} asks this; mention if it was reported by candidates), "questions": string[] (2-3, one sentence each) } ]
}
Do not invent facts about the candidate.`,
        },
        {
          role: "user",
          content: input.resumeText ? `Resume:\n"""\n${input.resumeText}\n"""` : "No resume provided.",
        },
      ],
    }),
  );
  return data;
}

export function companyInstructions(opts: {
  plan: InterviewPlan;
  round: RoundKind;
  company: string;
  role: string;
  minutes: number;
  candidateName: string | null;
  framework: string | null;
}): string {
  const roundName = ROUND_META[opts.round].label.toLowerCase();
  const rules =
    opts.round === "behavioral"
      ? [
          `This is the ${roundName} round. Expect STAR answers (situation, task, action, result).`,
          "If an answer is hypothetical or generic, ask for one specific real situation.",
          'Probe for their own part ("what did you do?", not the team) and for the result, ideally with numbers. Then ask one reflection question: what they learned or would do differently.',
          "If they can't think of an example, say any situation is fine — a project, college, an internship — and wait.",
          "One story per question. Don't accept the same story twice; ask for a different example.",
          ...(opts.framework ? [`You are assessing ${opts.framework}; don't name the principle in your question.`] : []),
        ]
      : [
          `This is the ${roundName} round.`,
          "For fundamentals, ask them to explain in their own words and give a practical example, then go one level deeper.",
          "For their project, push on design choices and trade-offs, not just what it does.",
          ...RESUME_RULES,
        ];

  return interviewerInstructions({
    plan: opts.plan,
    minutes: opts.minutes,
    candidateName: opts.candidateName,
    intro: `You are Alex, an engineer at ${opts.company} running a ${opts.minutes}-minute ${roundName} interview for a ${opts.role} position, in ${opts.company}'s usual style.`,
    rules,
  });
}
