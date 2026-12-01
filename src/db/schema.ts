/**
 * Drizzle schema. Keep this file the source of truth; run `pnpm db:push`
 * after edits.
 *
 * The app has two surfaces — Dashboard and Practice. Tables: users, the
 * interviews they take, and for company practice: shared company research
 * (cached per company/role/level) plus each user's saved company preps.
 */
import {
  pgTable,
  text,
  timestamp,
  integer,
  jsonb,
  pgEnum,
  uuid,
  index,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { relations } from "drizzle-orm";
import type { RoundKind } from "@/lib/rounds";

// ─────────────────────────────────────────────────────────────
// Enums
// ─────────────────────────────────────────────────────────────

/** Which Practice form the interview came from. */
export const interviewTypeEnum = pgEnum("interview_type", ["company", "resume", "dsa"]);
export const interviewStatusEnum = pgEnum("interview_status", [
  "scheduled",
  "in_progress",
  "completed",
  "cancelled",
]);
export const difficultyEnum = pgEnum("difficulty", ["easy", "medium", "hard"]);

// ─────────────────────────────────────────────────────────────
// Users
// ─────────────────────────────────────────────────────────────

export type LeetcodeTopics = {
  username: string;
  fetchedAt: string; // ISO
  tags: Array<{ slug: string; name: string; solved: number }>;
};

export const users = pgTable("users", {
  id: uuid("id").defaultRandom().primaryKey(),
  clerkId: text("clerk_id").notNull().unique(),
  email: text("email").notNull().unique(),
  name: text("name"),
  avatarUrl: text("avatar_url"),
  // Used by DSA practice to learn which topics the user already knows.
  leetcodeUsername: text("leetcode_username"),
  // Cached solved-topic counts for that username (refreshed daily).
  leetcodeTopics: jsonb("leetcode_topics").$type<LeetcodeTopics>(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

// ─────────────────────────────────────────────────────────────
// Company research (shared cache) + company preps (per user)
// ─────────────────────────────────────────────────────────────

/** A question found online, with the site (and page, when known) it came from. */
export type SourcedQuestion = { question: string; source: string; url?: string };

/** One LeetCode problem from the company-wise dataset. */
export type CompanyDsaProblem = {
  title: string;
  slug: string;
  difficulty: "easy" | "medium" | "hard";
  frequency: number; // 0-100, relative within the window
  topics: string[];
  window: "30d" | "3m" | "6m";
};

export type CompanyResearchData = {
  /** 2-4 sentences on how this company's process runs for this level. */
  overview: string;
  rounds: Array<{ kind: RoundKind; name: string; description: string; focus: string[] }>;
  /** CS / role fundamentals they ask about (e.g. OOP, DBMS indexing, OS). */
  fundamentals: string[];
  technicalQuestions: Array<SourcedQuestion & { topic: string }>;
  lldQuestions: SourcedQuestion[];
  hldQuestions: SourcedQuestion[];
  behavioral: { framework: string | null; themes: string[]; questions: SourcedQuestion[] };
  sources: Array<{ title: string; url: string }>;
  /** From the LeetCode company-wise dataset; null when the company isn't in it. */
  dsa: {
    datasetCompany: string;
    topTopics: Array<{ topic: string; share: number }>; // share 0-1, last 6 months
    problems: CompanyDsaProblem[]; // most recent window first, by frequency
  } | null;
};

/**
 * What a company's interviews look like for a role + level, researched once
 * and shared by every user who preps for the same thing.
 */
export const companyResearch = pgTable("company_research", {
  id: uuid("id").defaultRandom().primaryKey(),
  key: text("key").notNull().unique(), // normalised company|role|experience
  company: text("company").notNull(),
  role: text("role").notNull(),
  experience: text("experience").notNull(),
  status: text("status").$type<"pending" | "ready" | "failed">(),
  data: jsonb("data").$type<CompanyResearchData>(),
  error: text("error"),
  requestedAt: timestamp("requested_at", { withTimezone: true }),
  researchedAt: timestamp("researched_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

/** A user's saved "I'm preparing for X" — the hub their company rounds hang off. */
export const companyPreps = pgTable(
  "company_preps",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    researchId: uuid("research_id")
      .notNull()
      .references(() => companyResearch.id),
    company: text("company").notNull(),
    role: text("role").notNull(),
    experience: text("experience").notNull(),
    // Optional: makes the technical round ask about their real projects.
    resumeFileName: text("resume_file_name"),
    resumeText: text("resume_text"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [uniqueIndex("company_preps_user_research_idx").on(t.userId, t.researchId)],
);

// ─────────────────────────────────────────────────────────────
// DSA problems (LeetCode statements, cached)
// ─────────────────────────────────────────────────────────────

export const CODE_LANGUAGES = ["python3", "java", "cpp", "javascript"] as const;
export type CodeLanguage = (typeof CODE_LANGUAGES)[number];

export type DsaProblem = {
  slug: string;
  title: string;
  difficulty: "easy" | "medium" | "hard";
  topics: Array<{ slug: string; name: string }>;
  /** Sanitised statement HTML, for display. */
  html: string;
  /** Plain-text statement, for the interviewer. */
  text: string;
  hints: string[];
  snippets: Partial<Record<CodeLanguage, string>>;
  /** "dsa" (LeetCode, the default) or "lld" (a generated design problem). */
  kind?: "dsa" | "lld";
  /** LLD: extension questions for the interviewer, never shown to the candidate. */
  followUps?: string[];
  /** LLD: where the question was reported. */
  source?: { site: string; url?: string };
};

export const leetcodeProblems = pgTable("leetcode_problems", {
  slug: text("slug").primaryKey(),
  paidOnly: integer("paid_only").notNull(), // 1 = premium, statement unavailable
  data: jsonb("data").$type<DsaProblem>(),
  fetchedAt: timestamp("fetched_at", { withTimezone: true }).defaultNow().notNull(),
});

/** The candidate's code in a DSA round. */
export type InterviewCode = { language: CodeLanguage; source: string; submittedAt: string | null };

// ─────────────────────────────────────────────────────────────
// Interviews
// ─────────────────────────────────────────────────────────────

/** Form inputs captured when the interview was created. Shape depends on `type`. */
export type InterviewConfig =
  | { type: "company"; prepId: string; round: RoundKind; company: string; role: string; experience: string }
  | { type: "resume"; role: string; resumeFileName: string; resumeText: string }
  | { type: "dsa"; difficulty: "easy" | "medium" | "hard"; leetcodeUsername: string | null };

/** One spoken turn, as transcribed by the live model. */
export type TranscriptEntry = {
  role: "interviewer" | "candidate";
  text: string;
  at: string; // ISO timestamp
};

/** What the interviewer plans to cover, generated before the call starts. */
export type InterviewPlan = {
  candidateSummary: string;
  topics: Array<{ title: string; why: string; questions: string[] }>;
};

/** Scored feedback, generated from the transcript after the call ends. */
export type InterviewFeedback = {
  overallScore: number; // 0-100
  verdict: "strong_hire" | "hire" | "lean_hire" | "no_hire";
  summary: string;
  criteria: Array<{ name: string; score: number; comment: string }>; // score 1-10
  strengths: string[];
  improvements: string[];
  questions: Array<{
    question: string;
    answerSummary: string;
    rating: "strong" | "ok" | "weak";
    feedback: string;
    betterAnswer: string;
  }>;
};

export const interviews = pgTable(
  "interviews",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    type: interviewTypeEnum("type").notNull(),
    status: interviewStatusEnum("status").default("scheduled").notNull(),
    config: jsonb("config").$type<InterviewConfig>().notNull(),
    // DSA rounds: the problem being solved and the latest code.
    problem: jsonb("problem").$type<DsaProblem>(),
    code: jsonb("code").$type<InterviewCode>(),
    // Set for company rounds: the prep this round belongs to.
    prepId: uuid("prep_id").references(() => companyPreps.id, { onDelete: "cascade" }),
    plan: jsonb("plan").$type<InterviewPlan>(),
    transcript: jsonb("transcript").$type<TranscriptEntry[]>().default([]).notNull(),
    endedReason: text("ended_reason"), // user_ended | interviewer_ended | time_up | error
    // Filled in after the call by generateFeedback().
    score: integer("score"),
    feedback: jsonb("feedback").$type<InterviewFeedback>(),
    feedbackStatus: text("feedback_status").$type<"pending" | "ready" | "failed" | "skipped">(),
    feedbackRequestedAt: timestamp("feedback_requested_at", { withTimezone: true }),
    durationSec: integer("duration_sec"),
    startedAt: timestamp("started_at", { withTimezone: true }),
    endedAt: timestamp("ended_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index("interviews_user_created_idx").on(t.userId, t.createdAt),
    index("interviews_prep_idx").on(t.prepId),
  ],
);

// ─────────────────────────────────────────────────────────────
// Relations
// ─────────────────────────────────────────────────────────────

export const usersRelations = relations(users, ({ many }) => ({
  interviews: many(interviews),
  companyPreps: many(companyPreps),
}));

export const interviewsRelations = relations(interviews, ({ one }) => ({
  user: one(users, { fields: [interviews.userId], references: [users.id] }),
  prep: one(companyPreps, { fields: [interviews.prepId], references: [companyPreps.id] }),
}));

export const companyResearchRelations = relations(companyResearch, ({ many }) => ({
  preps: many(companyPreps),
}));

export const companyPrepsRelations = relations(companyPreps, ({ one, many }) => ({
  user: one(users, { fields: [companyPreps.userId], references: [users.id] }),
  research: one(companyResearch, { fields: [companyPreps.researchId], references: [companyResearch.id] }),
  interviews: many(interviews),
}));
