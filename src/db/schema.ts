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
    // Filled in once the interview runs (live room is built next).
    score: integer("score"),
    feedback: jsonb("feedback"),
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
