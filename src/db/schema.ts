/**
 * Drizzle schema — mirrors §5 of PROJECT.md.
 * Keep this file the source of truth; run `pnpm db:generate` after edits.
 */
import {
  pgTable,
  text,
  timestamp,
  integer,
  boolean,
  jsonb,
  pgEnum,
  uuid,
  index,
  uniqueIndex,
  primaryKey,
} from "drizzle-orm/pg-core";
import { relations } from "drizzle-orm";

// ─────────────────────────────────────────────────────────────
// Enums
// ─────────────────────────────────────────────────────────────

export const difficultyEnum = pgEnum("difficulty", ["easy", "medium", "hard"]);
export const targetRoleEnum = pgEnum("target_role", [
  "sde1",
  "sde2",
  "senior",
  "staff",
  "em",
]);
export const roadmapItemTypeEnum = pgEnum("roadmap_item_type", [
  "dsa",
  "sysdesign",
  "mock",
  "milestone",
]);
export const mockModeEnum = pgEnum("mock_mode", ["company", "progress"]);
export const mockStatusEnum = pgEnum("mock_status", [
  "scheduled",
  "in_progress",
  "completed",
  "cancelled",
]);
export const notificationChannelEnum = pgEnum("notification_channel", [
  "email",
  "push",
  "in_app",
]);

// ─────────────────────────────────────────────────────────────
// Users
// ─────────────────────────────────────────────────────────────

export const users = pgTable("users", {
  id: uuid("id").defaultRandom().primaryKey(),
  clerkId: text("clerk_id").notNull().unique(),
  email: text("email").notNull().unique(),
  name: text("name"),
  avatarUrl: text("avatar_url"),
  targetRole: targetRoleEnum("target_role"),
  targetCompanies: text("target_companies").array().default([]),
  targetDate: timestamp("target_date", { withTimezone: true }),
  hoursPerDay: integer("hours_per_day_minutes"), // stored in minutes for precision
  timezone: text("timezone").default("UTC"),
  notificationPrefs: jsonb("notification_prefs").$type<{
    email: boolean;
    push: boolean;
    quietHoursStart?: string;
    quietHoursEnd?: string;
    events: {
      dailyPlan: boolean;
      revisionReminder: boolean;
      weeklyReport: boolean;
      mockReminder: boolean;
      streakAtRisk: boolean;
    };
  }>(),
  onboardedAt: timestamp("onboarded_at", { withTimezone: true }),

  // LeetCode link. Username is unique when set so two users can't bind the
  // same LC profile. verifiedAt is set once the username resolves on LC's
  // public GraphQL; lastSyncedAt is bumped by the sync worker.
  leetcodeUsername: text("leetcode_username").unique(),
  leetcodeVerifiedAt: timestamp("leetcode_verified_at", { withTimezone: true }),
  leetcodeLastSyncedAt: timestamp("leetcode_last_synced_at", { withTimezone: true }),

  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

// ─────────────────────────────────────────────────────────────
// Sheets → Steps → Lessons → Questions
// ─────────────────────────────────────────────────────────────

export const sheets = pgTable("sheets", {
  id: uuid("id").defaultRandom().primaryKey(),
  slug: text("slug").notNull().unique(), // striver-a2z | neetcode-150 | blind-75
  name: text("name").notNull(),
  source: text("source"),
  description: text("description"),
  isCurated: boolean("is_curated").default(true).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const steps = pgTable(
  "steps",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    sheetId: uuid("sheet_id")
      .notNull()
      .references(() => sheets.id, { onDelete: "cascade" }),
    order: integer("order").notNull(),
    title: text("title").notNull(),
    description: text("description"),
  },
  (t) => [uniqueIndex("steps_sheet_order_idx").on(t.sheetId, t.order)],
);

export const lessons = pgTable(
  "lessons",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    stepId: uuid("step_id")
      .notNull()
      .references(() => steps.id, { onDelete: "cascade" }),
    order: integer("order").notNull(),
    title: text("title").notNull(),
    description: text("description"),
  },
  (t) => [uniqueIndex("lessons_step_order_idx").on(t.stepId, t.order)],
);

export const questions = pgTable("questions", {
  id: uuid("id").defaultRandom().primaryKey(),
  title: text("title").notNull(),
  slug: text("slug").notNull().unique(),
  difficulty: difficultyEnum("difficulty").notNull(),
  tags: text("tags").array().default([]),
  description: text("description"),
  leetcodeUrl: text("leetcode_url"),
  gfgUrl: text("gfg_url"),
  takeUForwardUrl: text("takeuforward_url"),
  codingNinjasUrl: text("coding_ninjas_url"),
  articleUrl: text("article_url"),
  videoUrl: text("video_url"),
  practiceUrl: text("practice_url"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const sheetQuestions = pgTable(
  "sheet_questions",
  {
    sheetId: uuid("sheet_id")
      .notNull()
      .references(() => sheets.id, { onDelete: "cascade" }),
    lessonId: uuid("lesson_id")
      .notNull()
      .references(() => lessons.id, { onDelete: "cascade" }),
    questionId: uuid("question_id")
      .notNull()
      .references(() => questions.id, { onDelete: "cascade" }),
    order: integer("order").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.sheetId, t.questionId] }),
    index("sheet_questions_lesson_idx").on(t.lessonId, t.order),
  ],
);

// ─────────────────────────────────────────────────────────────
// User enrollment in sheets (any user can enroll in any peer sheet)
// ─────────────────────────────────────────────────────────────

export const userSheets = pgTable(
  "user_sheets",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    sheetId: uuid("sheet_id")
      .notNull()
      .references(() => sheets.id, { onDelete: "cascade" }),
    enrolledAt: timestamp("enrolled_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.sheetId] })],
);

// ─────────────────────────────────────────────────────────────
// Question progress — takeuforward-style: solved + revise as booleans,
// timestamps for the daily revision surfacing rules (see PROJECT.md §7).
// ─────────────────────────────────────────────────────────────

export const userQuestionProgress = pgTable(
  "user_question_progress",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    questionId: uuid("question_id")
      .notNull()
      .references(() => questions.id, { onDelete: "cascade" }),

    solved: boolean("solved").default(false).notNull(),
    solvedAt: timestamp("solved_at", { withTimezone: true }),

    revise: boolean("revise").default(false).notNull(),
    reviseFlaggedAt: timestamp("revise_flagged_at", { withTimezone: true }),

    lastTouchedAt: timestamp("last_touched_at", { withTimezone: true })
      .defaultNow()
      .notNull(),

    notes: text("notes"),
    codeSnippet: text("code_snippet"),
    language: text("language"),
    // Last stdin the user ran their code against in the practice terminal.
    // Persisted alongside the snippet so a run's inputs survive a reload.
    stdin: text("stdin"),
    approach: text("approach"),
    timeComplexity: text("time_complexity"),
    spaceComplexity: text("space_complexity"),

    attempts: integer("attempts").default(0).notNull(),
    timeSpentSec: integer("time_spent_sec").default(0).notNull(),

    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("uqp_user_question_idx").on(t.userId, t.questionId),
    // Revision surfacing rules query these frequently
    index("uqp_revise_flag_idx").on(t.userId, t.revise, t.lastTouchedAt),
    index("uqp_solved_at_idx").on(t.userId, t.solved, t.solvedAt),
  ],
);

// ─────────────────────────────────────────────────────────────
// System design
// ─────────────────────────────────────────────────────────────

export const systemDesignTopics = pgTable("system_design_topics", {
  id: uuid("id").defaultRandom().primaryKey(),
  slug: text("slug").notNull().unique(),
  title: text("title").notNull(),
  category: text("category").notNull(), // fundamentals | databases | caching | messaging | case_study
  difficulty: difficultyEnum("difficulty").notNull(),
  contentMarkdown: text("content_markdown"),
  resources: jsonb("resources").$type<Array<{ label: string; url: string }>>(),
  order: integer("order").default(0).notNull(),
});

export const userTopicProgress = pgTable(
  "user_topic_progress",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    topicId: uuid("topic_id")
      .notNull()
      .references(() => systemDesignTopics.id, { onDelete: "cascade" }),
    done: boolean("done").default(false).notNull(),
    revise: boolean("revise").default(false).notNull(),
    notes: text("notes"),
    diagramUrl: text("diagram_url"),
    lastTouchedAt: timestamp("last_touched_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    doneAt: timestamp("done_at", { withTimezone: true }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [uniqueIndex("utp_user_topic_idx").on(t.userId, t.topicId)],
);

// ─────────────────────────────────────────────────────────────
// Companies + company questions (source pool for company-mode mocks)
// ─────────────────────────────────────────────────────────────

export const companies = pgTable("companies", {
  id: uuid("id").defaultRandom().primaryKey(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  logoUrl: text("logo_url"),
  tier: text("tier"), // tier-1 | tier-2 | startup | fintech | ...
  focusAreas: text("focus_areas").array().default([]),
});

export const companyQuestions = pgTable(
  "company_questions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    questionId: uuid("question_id")
      .notNull()
      .references(() => questions.id, { onDelete: "cascade" }),
    role: text("role"), // sde1 | sde2 | senior | ...
    askedYear: integer("asked_year"),
    source: text("source"), // leetcode-discuss | glassdoor | user-submitted | ...
    frequency: integer("frequency").default(1).notNull(),
  },
  (t) => [
    uniqueIndex("cq_company_question_role_idx").on(t.companyId, t.questionId, t.role),
    index("cq_company_role_freq_idx").on(t.companyId, t.role, t.frequency),
  ],
);

// ─────────────────────────────────────────────────────────────
// Roadmap
// ─────────────────────────────────────────────────────────────

export const roadmaps = pgTable("roadmaps", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  targetCompanyId: uuid("target_company_id").references(() => companies.id, {
    onDelete: "set null",
  }),
  targetDate: timestamp("target_date", { withTimezone: true }),
  status: text("status").default("active").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const roadmapItems = pgTable(
  "roadmap_items",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    roadmapId: uuid("roadmap_id")
      .notNull()
      .references(() => roadmaps.id, { onDelete: "cascade" }),
    weekIndex: integer("week_index").notNull(),
    type: roadmapItemTypeEnum("type").notNull(),
    refId: uuid("ref_id"), // question | topic | company (interpretation depends on type)
    label: text("label"),
    priority: integer("priority").default(0).notNull(),
    status: text("status").default("planned").notNull(),
  },
  (t) => [index("roadmap_items_week_idx").on(t.roadmapId, t.weekIndex)],
);

// ─────────────────────────────────────────────────────────────
// Mock interviews
// ─────────────────────────────────────────────────────────────

export type MockTranscriptEntry = {
  role: "interviewer" | "candidate";
  text: string;
  ts: number;
  // "hint" marks an explicit Ask-for-hint exchange; "code" marks a candidate
  // turn that carried a code snapshot. Plain chat turns omit it.
  kind?: "hint" | "code";
  // Candidate turns only: "spoken" = dictated via push-to-talk (speech
  // recognition, may contain mis-hearings), "typed" = typed in the composer.
  // JSONB, so older transcripts without it stay valid — no migration.
  inputMode?: "spoken" | "typed";
  // Interview-phase markers. "start_coding" on the interviewer turn that
  // approved the approach; "done_coding" on the candidate's I'm-done turn.
  // Lets the voice call restore its phase after a reload.
  signal?: "start_coding" | "done_coding";
};

export type MockFeedback = {
  correctness: number;
  communication: number;
  optimality: number;
  edgeCases: number;
  verdict: string; // "Likely pass" | "Borderline" | "Needs work"
  summary: string;
  rubric: Array<{
    criterion: string;
    score: number;
    note: string;
    quote?: string;
    notes?: string[]; // up to 3 bullet points for the rubric card
  }>;
};

export const mockInterviews = pgTable(
  "mock_interviews",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    mode: mockModeEnum("mode").notNull(),
    companyId: uuid("company_id").references(() => companies.id, {
      onDelete: "set null",
    }),
    topic: text("topic"),
    role: text("role"),
    durationMin: integer("duration_min"),
    status: mockStatusEnum("status").default("scheduled").notNull(),
    startedAt: timestamp("started_at", { withTimezone: true }),
    endedAt: timestamp("ended_at", { withTimezone: true }),
    transcript: jsonb("transcript").$type<MockTranscriptEntry[]>(),
    audioUrl: text("audio_url"),
    feedback: jsonb("feedback").$type<MockFeedback>(),
    overallScore: integer("overall_score"),
    weakTopics: text("weak_topics").array().default([]),
    suggestedQuestionIds: uuid("suggested_question_ids").array().default([]),

    // The single problem this mock was run on. Nullable only so a deleted
    // question doesn't take the mock history with it.
    questionId: uuid("question_id").references(() => questions.id, {
      onDelete: "set null",
    }),
    // AI-written statement for questions with no imported description (most of
    // them — only a handful have one). Null when the stored description is used.
    problemStatement: jsonb("problem_statement").$type<{
      statement: string;
      examples: Array<{ input: string; output: string; explanation?: string }>;
      constraints: string[];
    }>(),
    // Last code snapshot the candidate shared (sent with a message or on end).
    // Feeds the feedback pass — the transcript alone can't judge correctness.
    finalCode: text("final_code"),
    language: text("language"),
    // Audit trail + cost tracking for the AI provider that ran the session.
    modelName: text("model_name"),
    usageTokensIn: integer("usage_tokens_in").default(0).notNull(),
    usageTokensOut: integer("usage_tokens_out").default(0).notNull(),
    endedReason: text("ended_reason"), // user_ended | time_up | cancelled | error
    // Set once the weak topics have been pushed into the Revise flag, so a
    // reload of the feedback page doesn't re-flag (and the UI can show "Added").
    weakTopicsAppliedAt: timestamp("weak_topics_applied_at", { withTimezone: true }),
    reviseAddedCount: integer("revise_added_count"),

    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("mock_interviews_user_created_idx").on(t.userId, t.createdAt)],
);

// ─────────────────────────────────────────────────────────────
// Revision queue (materialized per day, per user)
// ─────────────────────────────────────────────────────────────

export const revisionQueues = pgTable(
  "revision_queues",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    date: timestamp("date", { mode: "date" }).notNull(),
    questionIds: uuid("question_ids").array().default([]),
    topicIds: uuid("topic_ids").array().default([]),
    completedQuestionIds: uuid("completed_question_ids").array().default([]),
    completedTopicIds: uuid("completed_topic_ids").array().default([]),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [uniqueIndex("rq_user_date_idx").on(t.userId, t.date)],
);

// ─────────────────────────────────────────────────────────────
// Notifications
// ─────────────────────────────────────────────────────────────

export const notifications = pgTable(
  "notifications",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    channel: notificationChannelEnum("channel").notNull(),
    type: text("type").notNull(),
    payload: jsonb("payload").$type<Record<string, unknown>>(),
    scheduledAt: timestamp("scheduled_at", { withTimezone: true }),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    readAt: timestamp("read_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("notifications_user_unread_idx").on(t.userId, t.readAt)],
);

export const weeklyReports = pgTable(
  "weekly_reports",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    weekStart: timestamp("week_start", { mode: "date" }).notNull(),
    stats: jsonb("stats").$type<Record<string, unknown>>(),
    tldr: text("tldr"),
    highlights: text("highlights"),
    gaps: text("gaps"),
    nextWeekPlan: text("next_week_plan"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [uniqueIndex("wr_user_week_idx").on(t.userId, t.weekStart)],
);

// ─────────────────────────────────────────────────────────────
// Relations
// ─────────────────────────────────────────────────────────────

export const usersRelations = relations(users, ({ many }) => ({
  progress: many(userQuestionProgress),
  topicProgress: many(userTopicProgress),
  roadmaps: many(roadmaps),
  mocks: many(mockInterviews),
  enrolledSheets: many(userSheets),
}));

export const sheetsRelations = relations(sheets, ({ many }) => ({
  steps: many(steps),
  enrolledUsers: many(userSheets),
}));

export const stepsRelations = relations(steps, ({ one, many }) => ({
  sheet: one(sheets, { fields: [steps.sheetId], references: [sheets.id] }),
  lessons: many(lessons),
}));

export const lessonsRelations = relations(lessons, ({ one, many }) => ({
  step: one(steps, { fields: [lessons.stepId], references: [steps.id] }),
  sheetQuestions: many(sheetQuestions),
}));

export const questionsRelations = relations(questions, ({ many }) => ({
  sheetLinks: many(sheetQuestions),
  companyLinks: many(companyQuestions),
}));

export const userQuestionProgressRelations = relations(
  userQuestionProgress,
  ({ one }) => ({
    user: one(users, {
      fields: [userQuestionProgress.userId],
      references: [users.id],
    }),
    question: one(questions, {
      fields: [userQuestionProgress.questionId],
      references: [questions.id],
    }),
  }),
);
