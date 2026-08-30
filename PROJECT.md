# InterviewPrepAI — Project Spec

> The single place to track, practice, and revise everything you need for your
> next tech interview — with an AI coach that knows exactly what companies ask.

**Owner:** Tushar (solo builder, self-first)
**Status:** Pre-implementation. Design done. Stack locked.

---

## 1. What we're building

- Primary user (MVP): the builder themselves — a software engineer preparing
  for interviews at SDE / SDE-2 / Senior tier. External users come later.
- Differentiators vs. LeetCode / Pramp / Interviewing.io:
  1. Unified tracker (DSA + system design + behavioral + projects)
  2. Spaced-repetition revision built in from day one
  3. Company-specific AI mock interviews (voice)
  4. Adaptive roadmap based on real progress

## 2. Core product loops

Every feature must serve one of these three loops:

1. **Learn** — plan → study → mark done → revise
2. **Practice** — take mock → get feedback → identify gaps → adjust plan
3. **Signal** — weekly report → adjust roadmap → notify → repeat

## 3. MVP feature scope

- Auth (Clerk: Google + email/password)
- 6-step onboarding wizard → generates Roadmap
- **DSA Tracker** — user picks from Striver A2Z (455 Qs, 18 steps),
  NeetCode 150, and Blind 75 as peer sheets (no "primary" among them);
  can enroll in more later. Row UI matches takeuforward: **Problem ·
  Difficulty · Article/Video/Practice links · Solved (checkbox) · Revise
  (checkbox) · Notes**. Two independent boolean flags per question; no
  four-state enum, no confidence rating.
  Per-question data: notes (markdown), code (Monaco), approach,
  time/space complexity, timestamps for solved/revise toggles.
- **Revision** — daily list surfaces (a) items with `Revise` flag not
  touched in 7+ days, (b) items solved 7 days ago, (c) items solved
  30 days ago. Simple time-based rules, no SM-2, no confidence input.
  Dashboard shows "Revision due today" count.
- **System Design Tracker** — modules + case studies
- **Dashboard** — streak, solved this week, revision due, readiness score,
  next scheduled mock, today's plan, 15-topic mastery heatmap
- **AI Mock Interview (voice)** — two modes:
  1. **Company-mode**: fetches recent Qs for the target company
  2. **Progress-based mode**: AI reads what the user actually studied
     (recent solved, topic progress, notes activity) and builds a mock
     across their studied ground, with occasional adjacent-gap injections
  Monaco for DSA rounds and tldraw for system design; 4-criterion rubric
  (Correctness, Communication, Optimality, Edge Cases); weak topics loop
  back to the Revise flag on affected questions.
- **Roadmap** — weekly plan, drag to reorder, rebalance
- **Weekly Report** — Sunday cron, Claude-generated narrative
- **Notifications** — email (Resend) + web push, quiet hours
- **Notes** — Tiptap markdown, linkable to questions/topics

### Deferred (Phase 2+)
Project tracker, behavioral story bank, resume review, community sheets, peer
mocks, LeetCode Chrome extension sync, mobile, paid tier.

## 4. Tech stack (locked)

- **Framework**: Next.js 15 (App Router) + TypeScript, single repo
- **API**: tRPC (type-safe end-to-end)
- **DB**: Postgres on Neon + Drizzle ORM
- **Auth**: Clerk
- **Jobs**: Inngest (revision queue, weekly report, notifications)
- **AI**: Claude Opus (interviewer, feedback, reports); Whisper (STT);
  OpenAI TTS (Phase 1)
- **Voice pipeline**: small Fastify service, only for the voice mock,
  deployed to Fly.io
- **Vector**: pgvector on the same Postgres
- **Files**: Cloudflare R2
- **Email**: Resend. **Push**: Web Push API
- **Hosting**: Vercel (Next.js) + Neon + Inngest cloud + Fly (voice)
- **Analytics**: PostHog. **Errors**: Sentry.

### UI stack
- Tailwind v4 + tokens from `DESIGN.md`
- base-ui (headless primitives)
- cmdk (⌘K), Sonner (toasts), motion (animation), NumberFlow (numeric anim),
  shiki (highlighting), recharts (charts), dnd kit (drag), Virtuoso (long lists),
  zustand (client state), TanStack Query (server state), clsx + cva (classes),
  next-themes (dark mode)
- Monaco (code editor), tldraw (whiteboard), Tiptap (markdown),
  react-day-picker (dates)

## 5. Data model (MVP tables)

```
User                id, email, name, avatar, targetRole, targetCompanies[],
                    targetDate, hoursPerDay, timezone, notificationPrefs, createdAt

Sheet               id, name, source, description, isCurated
Step                id, sheetId, order, title, description
Lesson              id, stepId, order, title, description
Question            id, title, slug, difficulty, tags[],
                    leetcodeUrl, gfgUrl, takeUForwardUrl, codingNinjasUrl,
                    description
SheetQuestion       sheetId, lessonId, questionId, order

UserQuestionProgress
                    id, userId, questionId,
                    solved (bool), solvedAt,
                    revise (bool), reviseFlaggedAt,
                    lastTouchedAt,
                    notes, codeSnippet, language,
                    approach, timeComplexity, spaceComplexity,
                    timeSpentSec, attempts

SystemDesignTopic   id, title, category, difficulty, contentRef
UserTopicProgress   id, userId, topicId, status, notes, diagramUrl,
                    confidence, nextRevisionAt

Company             id, name, slug, logo, tier, focusAreas[]
CompanyQuestion     id, companyId, questionId, role, askedYear, source, frequency

Roadmap             id, userId, name, targetCompanyId?, targetDate, status
RoadmapItem         id, roadmapId, weekIndex, type, refId, priority, status

MockInterview       id, userId, mode, companyId?, topic?, role,
                    startedAt, endedAt, status,
                    transcript, audioUrl?,
                    feedback (correctness/communication/optimality/edgeCases),
                    overallScore, weakTopics[], suggestedQuestions[]

RevisionQueue       id, userId, date, itemIds[], completedIds[]
Notification        id, userId, channel, type, payload, scheduledAt, sentAt, readAt
WeeklyReport        id, userId, weekStart, stats, tldr, highlights, gaps, nextWeekPlan
```

## 6. Key user flows

### 6.1 First-time to onboarded
Landing → Sign up → 6-step wizard → Roadmap generated → Dashboard (first render).

### 6.2 Daily learning loop
Open app → Dashboard → Start revision (up to 10 due today from the 3 rules
in §7) → user re-reads / re-solves each and untoggles `Revise` if confident,
or leaves it flagged → open a new question → Monaco + notes + approach →
tick `Solved` (and optionally `Revise` if it felt shaky) → streak +1,
solved-this-week +1.

### 6.3 Mock interview loop
Mock Lobby → pick **Company-mode** (choose company + role + round type) OR
**Progress-based mode** (no picking — AI builds a mock across what you've
studied) → voice on → warm-up card → Live Room (AI interviewer, Monaco/tldraw,
transcript strip) → end interview → Feedback Report (score ring, 4 rubric
cards, verdict, weak topics) → "Add to Revision" → affected questions get
`Revise = true`, surface tomorrow.

### 6.4 Weekly signal loop
Sunday cron → WeeklyReport generated → email + dashboard card →
user reads → "Adjust roadmap" → downstream weeks re-planned.

### 6.5 Roadmap adjustment
Target date shifts → user opens Adjust modal → Claude rebalances → Today's Plan
updates tomorrow.

### 6.6 Notes flow
Notes → new note → markdown + slash commands → link to a question/topic →
appears under that item's linked-notes list.

## 7. Business logic

### Revision surfacing (no SM-2, no confidence)
Daily job builds today's revision list from three simple rules:
```
1. UserQuestionProgress.revise == true AND lastTouchedAt < today - 7d
2. UserQuestionProgress.solved == true AND solvedAt in [today - 7d ± 1d]
3. UserQuestionProgress.solved == true AND solvedAt in [today - 30d ± 2d]
```
Cap: 10 items per day; oldest first.

### Readiness score (0–100)
- 40% enrolled-sheet questions marked solved
- 25% avg mock score over last 3 mocks
- 20% revision consistency (revise-flagged items touched in last 14 days)
- 15% system design coverage %

### Mock generation

**Company-mode**
1. Pick company + role + round type + duration.
2. Weight `CompanyQuestion` by frequency × recency.
3. Prefer questions the user hasn't recently solved.
4. Claude system prompt frames the interviewer's persona for that company.

**Progress-based mode**
1. Query the user's studied ground:
   - Questions solved in the last 14 days (weight 3×)
   - Questions solved in the last 30 days (weight 2×)
   - System design topics with `UserTopicProgress.status = done`
   - Notes activity as a signal of active study
2. Build a candidate pool weighted by recency × volume per topic.
3. Inject 1–2 questions from an adjacent weak topic to stress-test.
4. Claude runs the mock across that pool.

**Both modes** share the voice pipeline:
- User audio → Whisper → Claude → OpenAI TTS
- On end: transcript → Claude with rubric prompt → structured JSON feedback
- Weak topics extracted from feedback → set `revise = true` on affected
  `UserQuestionProgress` rows so they surface in tomorrow's revision list

### Notification cadence
- Daily plan at user's wake time
- Nudge every 4h if revision queue untouched (cap 2/day)
- Weekly report Sunday morning
- Ad-hoc: mock scheduled, streak at risk, report ready

## 8. Non-goals (explicit)

- No mobile app in MVP
- No paid tier, pricing, or billing in MVP
- No community / social features
- No LeetCode auto-sync (manual "mark solved" only)
- No behavioral prep beyond company-mode mocks
- No GitHub activity sync
- No project tracker in MVP
- No "MAANG" branding
- No public sharing of notes/progress in MVP

## 9. Build order (vertical slices)

- **Step 0 (Day 1–2)**: Next.js repo + Tailwind + tokens + Clerk + Neon +
  Drizzle + Vercel deploy. Blank authenticated dashboard.
- **Step 1 (Day 3–5)**: Schema + Striver A2Z seed script (455 Qs).
- **Step 2 (Week 2)**: DSA Tracker vertical slice end-to-end.
- **Step 3 (Week 3)**: Spaced repetition + daily revision queue.
- **Step 4 (Week 4)**: Dashboard populated from real data.
- **Step 5**: System Design tracker.
- **Step 6**: Mock interview (text-first spike → voice).
- **Step 7**: Weekly report + notifications.

## 10. Success criteria

- Week 1: log in, browse Striver A2Z, mark 10 real questions solved with notes.
- Week 4: daily use replaces existing spreadsheet.
- Week 8: 3 real AI mock interviews taken; feedback influenced revision.
- Week 12: app is genuinely helping through a real interview cycle.
