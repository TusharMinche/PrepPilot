/**
 * LLD round: one object-oriented design problem, written as classes and
 * interfaces in the coding room while talking it through with Alex.
 *
 * The question comes from the company research (what candidates reported),
 * falling back to classic problems. A text model expands the one-line
 * question into a scoped problem: what the candidate sees (summary,
 * requirements, out of scope) and what only Alex sees (expected core
 * entities, extension follow-ups).
 */
import { z } from "zod";
import type { DsaProblem, InterviewPlan, SourcedQuestion } from "@/db/schema";
import { env } from "@/env";
import { completeJson, withModelFallback } from "../ai";
import { interviewerInstructions } from "./resume";

const CLASSIC: string[] = [
  "Design a parking lot",
  "Design an LRU cache",
  "Design an elevator system",
  "Design a rate limiter",
  "Design a movie ticket booking system",
  "Design a vending machine",
  "Design an expense-sharing app like Splitwise",
  "Design a library management system",
  "Design a snake and ladder game",
  "Design a logging framework",
];

export const lldSlug = (question: string) =>
  "lld-" +
  question
    .toLowerCase()
    .replace(/^design (an?|the) /, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 60);

const specSchema = z.object({
  title: z.string().min(1).max(80),
  difficulty: z.enum(["easy", "medium", "hard"]),
  summary: z.string().min(1).max(600),
  requirements: z.array(z.string().min(1).max(200)).min(3).max(8),
  constraints: z.array(z.string().max(200)).max(5),
  outOfScope: z.array(z.string().max(200)).max(4),
  coreEntities: z.array(z.string().max(120)).min(2).max(10),
  followUps: z.array(z.string().max(250)).min(2).max(4),
  topics: z.array(z.string().max(40)).max(5),
});

export async function pickLldProblem(opts: {
  reported: SourcedQuestion[];
  exclude: Set<string>;
  company: string | null;
  experience: string | null;
}): Promise<DsaProblem> {
  const fresh = <T extends { question: string }>(qs: T[]) => qs.filter((q) => !opts.exclude.has(lldSlug(q.question)));
  const reported = fresh(opts.reported);
  const classic = fresh(CLASSIC.map((question) => ({ question, source: "" } as SourcedQuestion)));
  // Prefer what this company actually asked; fall back to the classics.
  const pool: SourcedQuestion[] = reported.length
    ? reported
    : classic.length
      ? classic
      : CLASSIC.map((question) => ({ question, source: "" }));
  const pick = pool[Math.floor(Math.random() * pool.length)]!;

  const { data: spec } = await withModelFallback([env.MOCK_MODEL, env.FEEDBACK_MODEL, env.LITE_MODEL], (model) =>
    completeJson({
      model,
      schema: specSchema,
      messages: [
        {
          role: "system",
          content: `You turn a one-line low-level design (LLD) interview question into a well-scoped 30-minute interview problem${opts.company ? ` as ${opts.company} would ask it` : ""}${opts.experience ? ` for a candidate with ${opts.experience} of experience` : ""}.

Return JSON:
{
  "title": "Design a …" (short),
  "difficulty": "easy" | "medium" | "hard",
  "summary": "2-3 sentences describing the system to design",
  "requirements": ["4-6 concrete functional requirements, each one sentence"],
  "constraints": ["0-3 constraints, e.g. concurrency or scale assumptions"],
  "outOfScope": ["1-3 things to leave out, e.g. UI, payments, persistence"],
  "coreEntities": ["the 4-8 main classes/interfaces a good design has, with one-line roles — for the interviewer only"],
  "followUps": ["2-3 extension questions an interviewer asks after the core design, e.g. 'now add VIP parking spots'"],
  "topics": ["1-4 tags, e.g. OOP, Strategy pattern, Concurrency"]
}
Keep it solvable in 30 minutes: core classes, interfaces and key methods, not a full implementation.`,
        },
        { role: "user", content: pick.question },
      ],
    }),
  );

  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const list = (items: string[]) => `<ul>${items.map((i) => `<li>${esc(i)}</li>`).join("")}</ul>`;
  const section = (title: string, items: string[]) =>
    items.length ? `<p><strong>${title}</strong></p>${list(items)}` : "";
  const task =
    "Write the core classes, interfaces and key method signatures (with short bodies where it matters). You don't need a full implementation or a main().";

  const html = [
    `<p>${esc(spec.summary)}</p>`,
    section("Requirements", spec.requirements),
    section("Constraints", spec.constraints),
    section("Out of scope", spec.outOfScope),
    `<p><em>${task}</em></p>`,
  ].join("");
  const text = [
    spec.summary,
    `Requirements:\n${spec.requirements.map((r) => `- ${r}`).join("\n")}`,
    spec.constraints.length ? `Constraints:\n${spec.constraints.map((r) => `- ${r}`).join("\n")}` : "",
    spec.outOfScope.length ? `Out of scope:\n${spec.outOfScope.map((r) => `- ${r}`).join("\n")}` : "",
    task,
  ]
    .filter(Boolean)
    .join("\n\n");

  const header = (c: string) => `${c} ${spec.title}\n${c} Write your classes, interfaces and key methods here.\n\n`;
  return {
    kind: "lld",
    slug: lldSlug(pick.question),
    title: spec.title,
    difficulty: spec.difficulty,
    topics: spec.topics.map((t) => ({ slug: t.toLowerCase().replace(/[^a-z0-9]+/g, "-"), name: t })),
    html,
    text,
    // For the interviewer: the shape of a good answer, used as nudges.
    hints: spec.coreEntities,
    followUps: spec.followUps,
    snippets: { python3: header("#"), java: header("//"), cpp: header("//"), javascript: header("//") },
    source: pick.source ? { site: pick.source, url: pick.url } : undefined,
  };
}

export function lldPlan(problem: DsaProblem): InterviewPlan {
  return {
    candidateSummary: `Designing "${problem.title}" in a low-level design round.`,
    topics: [
      {
        title: problem.title,
        why: `Topics: ${problem.topics.map((t) => t.name).join(", ")}`,
        questions: [
          "Clarify requirements and scope",
          "Identify the core entities and their relationships",
          "Write the classes, interfaces and key methods",
          "Discuss design choices and patterns",
          ...(problem.followUps ?? []),
        ],
      },
    ],
  };
}

export function lldInstructions(opts: {
  problem: DsaProblem;
  minutes: number;
  candidateName: string | null;
  company: string | null;
  role: string;
}): string {
  const p = opts.problem;
  const intro = `You are Alex, a senior engineer${opts.company ? ` at ${opts.company}` : ""} running a ${opts.minutes}-minute low-level design (object-oriented design) interview for a ${opts.role} position${opts.company ? `, in ${opts.company}'s usual style` : ""}. The candidate sees the problem below and a code editor on their screen, where they write classes and interfaces. You can't see their screen: their code reaches you only through system notes.

The problem: "${p.title}"
"""
${p.text}
"""
For you only (never read these out):
- A good design has roughly these core entities: ${p.hints.join("; ")}
- Extension follow-ups, for after the core design: ${(p.followUps ?? []).join(" | ")}`;

  return interviewerInstructions({
    intro,
    plan: lldPlan(p),
    minutes: opts.minutes,
    candidateName: opts.candidateName,
    opening: `Greet them in one line and introduce yourself by first name. This is a design round, so skip a long introduction: tell them "${p.title}" is on their screen and ask them to start by clarifying requirements.`,
    rules: [
      "Answer their scoping questions with sensible, decisive choices. If they don't ask any, prompt once with an example (\"for instance: who uses it, which operations matter most, any scale or concurrency expectations?\").",
      "Before they write code, ask for a quick overview of the main classes and how they relate. If they want to jump straight to code, push once: \"Give me a 30-second overview of the main classes first, so we're aligned.\" If they still prefer to code, let them.",
      "If a key entity is missing from their overview, ask how they'd represent that part (\"how would you model …?\") without naming the class. Don't confirm a design as right; ask why they chose it.",
      "Then tell them to write the core classes, interfaces and key methods, and that you'll stay quiet while they write.",
      "When a system note says they started coding: stay completely silent. Only speak if they talk to you; then answer in one or two sentences.",
      "Code snapshots in system notes are for your context. Don't comment on unsubmitted code unless they ask.",
      "When a system note says they submitted code: review the design. Ask why they chose key abstractions, which design patterns apply and why, how responsibilities are split, and about thread safety if relevant. Then ask one or two of the extension follow-ups and how their design would change.",
      "Never write the design or code for them. Guide with questions.",
    ],
  });
}
