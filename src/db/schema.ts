/**
 * Drizzle schema. Keep this file the source of truth; run `pnpm db:push`
 * after edits.
 *
 * The app has two surfaces — Dashboard and Practice — so the schema is just
 * users + the interviews they start from the Practice form.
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
} from "drizzle-orm/pg-core";
import { relations } from "drizzle-orm";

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

export const users = pgTable("users", {
  id: uuid("id").defaultRandom().primaryKey(),
  clerkId: text("clerk_id").notNull().unique(),
  email: text("email").notNull().unique(),
  name: text("name"),
  avatarUrl: text("avatar_url"),
  // Used by DSA practice to learn which topics the user already knows.
  leetcodeUsername: text("leetcode_username"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

// ─────────────────────────────────────────────────────────────
// Interviews
// ─────────────────────────────────────────────────────────────

/** Form inputs captured when the interview was created. Shape depends on `type`. */
export type InterviewConfig =
  | { type: "company"; company: string; role: string; experience: string }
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
  (t) => [index("interviews_user_created_idx").on(t.userId, t.createdAt)],
);

// ─────────────────────────────────────────────────────────────
// Relations
// ─────────────────────────────────────────────────────────────

export const usersRelations = relations(users, ({ many }) => ({
  interviews: many(interviews),
}));

export const interviewsRelations = relations(interviews, ({ one }) => ({
  user: one(users, { fields: [interviews.userId], references: [users.id] }),
}));
