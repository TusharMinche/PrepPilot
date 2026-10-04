# PRD — Mock Interview

**Owner:** Tushar · **Status:** Draft, ready to build · **Target branch:** `feat/mock-interview`
**Scope:** Step 6 from [PROJECT.md §9](../PROJECT.md). System design mocks explicitly deferred.

---

## 1. Context

PrepPilot already tracks what the user has studied (Steps 0–4). The user can:

- Enroll in sheets, mark Solved / Revise, write notes & code
- Open a question in a fullscreen practice route with a terminal
- See today's revision queue + a real-numbers dashboard
- Get daily + weekly email reminders

Mock Interview is the **differentiating feature** — it closes the Practice loop
in PROJECT.md §2 by letting the user actually simulate an interview and
getting feedback that loops back into the Revise flag on affected questions.

> *"Take mock → get feedback → identify gaps → adjust plan."*

---

## 2. Goals

1. User can start a **mock interview** from a dedicated route, pick a mode,
   and work through a single DSA problem under interview conditions
   (interviewer asks, user explains + codes, interviewer probes, rubric at end).
2. **Two modes** — *Company-mode* (interview styled after a target company's
   question pool) and *Progress-based mode* (AI picks a question from what
   the user has recently been studying).
3. **Rubric-based feedback** — 4 criteria, structured JSON, scored 0–100
   overall. Verdict in plain language. Weak topics identified.
4. **Loop back** — weak topics automatically set `revise = TRUE` on affected
   `user_question_progress` rows so they surface in tomorrow's revision queue.
5. **Transcript stored** so the user can review past mocks.
6. **Text-first MVP** — chat + code editor. Voice (Whisper STT + TTS) is a
   deliberate Phase 2 extension of this feature, not blocking the MVP.

## 3. Non-goals (this feature, not never)

- Voice interview (Phase 2 within this feature after text ships + is used)
- System design rounds / whiteboard
- Behavioral-only rounds
- Multi-turn multi-problem sessions (one problem per mock in MVP)
- Peer / human mock matching
- Scheduling with calendar invites (user starts mocks ad-hoc)
- Scored-against-grading-rubric with pass/fail certification
- Mobile — desktop-first like the rest of the app
- Live human proctor features (camera, screen share)

---

## 4. User flows

### 4.1 Starting a mock from the lobby

```
Sidebar → "Mock Interview"
→ /mock lobby page
→ pick mode card: Company-specific  OR  Progress-based
   • Company: pick company (dropdown of 12 seeded) + role (SDE-1/2/Senior)
   • Progress: no picking — AI reads what you've studied
→ "Start mock" button
→ /mock/[sessionId] live room
```

### 4.2 Live mock room

```
Load → AI interviewer greets by name, states the problem
→ User reads problem on left pane
→ User types approach / asks clarifying questions in a chat strip
→ AI responds (clarifies constraints, asks follow-ups, nudges when stuck)
→ User writes code in the right pane (same CodeMirror editor as practice terminal)
→ Timer counts up (session duration shown)
→ User submits code → AI reviews live, asks about complexity
→ User clicks "End interview" (or runs out of soft time budget)
→ Transition to "Generating your feedback…" state
```

### 4.3 Feedback report

```
Score ring (0-100) with 4 sub-scores
Verdict sentence ("Likely pass but revise DP on subsequences")
Rubric breakdown (per criterion: score + quote from transcript + improvement note)
Weak topics as chips → auto-added to Revise with a visible notice
"Retry a similar question" + "Back to lobby" buttons
Full transcript accordion
```

### 4.4 Mock history

```
Sidebar → Mock Interview → "History" tab
→ Grid of past mocks: date, company/topic, score, duration, "View feedback"
```

---

## 5. Modes in detail

### 5.1 Company-mode

**Input:** company (from `companies` table) + role (sde1 / sde2 / senior) +
round type (always `dsa` in MVP).

**Question selection algorithm:**

```
1. If company_questions has rows for (company, role):
     Pick weighted by (frequency × recency), prefer unseen by this user.
2. Else (we haven't seeded company_questions yet):
     Query LC-tagged questions where tags include "company:<slug>" (not in
     the schema yet) — skip for MVP.
3. Fallback:
     Pick a Medium/Hard question from the user's enrolled sheets that:
       - the user hasn't solved recently
       - matches typical patterns for that company (e.g., Amazon favors
         behavioral + system-design-lite, Google favors graph + DP). The
         Claude interviewer prompt is told the company name and will pick
         thematically.
```

**Known gap:** `company_questions` table exists but has no seed data today.
MVP accepts the fallback (step 3) — ship behind a "This company's seed is
coming soon — picking from your sheets with company context" note. Phase 2
can hand-curate 20–50 top questions per company into the table.

### 5.2 Progress-based mode

**Input:** none (fully AI-driven).

**Question selection algorithm:**

```
Build candidate pool, weighted:
  - Solved in last 14 days → weight 3
  - Solved in last 30 days → weight 2
  - Revise-flagged         → weight 2
  - Topics with 3+ attempts → weight 1 (familiar ground to test depth)

Inject 1–2 adjacent-gap questions:
  - For each top-weight topic, find a question from a related topic the
    user hasn't touched. "Adjacent" is defined by tag overlap in the
    questions.tags array.

Pick ONE question from the final pool with weight-proportional probability.
```

If the pool is empty (new user with no progress), show onboarding-style
empty state: "Solve a few questions first, then come back."

---

## 6. UI

### 6.1 Routes

| Route | Purpose |
|---|---|
| `/mock` | Lobby — pick mode, start |
| `/mock/[sessionId]` | Live room (fullscreen, no app chrome) |
| `/mock/[sessionId]/feedback` | Feedback report (standard app chrome) |
| `/mock/history` | Past mocks grid |

### 6.2 Lobby

Two side-by-side cards:

**Company-specific**
- Searchable company dropdown with logos (reuse `companies.logoUrl`)
- Role radio: SDE-1 / SDE-2 / Senior
- Round type: DSA (only option in MVP — chip, visually disabled "System Design (soon)")
- Below card: "Top 5 recent questions" preview if the company has
  `company_questions` rows; else "AI will pick based on this company's style"

**Progress-based**
- No form inputs — just an explainer: "AI picks from what you've studied
  recently + one gap-check question"
- Little stats row: "N topics in rotation · last activity 3 hours ago"

**Below both:** mode toggle (Text / Voice — Voice disabled "Phase 2"),
duration budget slider (15 / 30 / 45 min — soft, interview can go over),
primary "Start mock" CTA.

**Past mocks section** below: grid of history cards (reuse the one used by
`/mock/history`).

### 6.3 Live room — layout

Fullscreen, uses the same `(practice)` route group pattern we built for the
fullscreen practice page (no sidebar, thin top bar only).

```
┌───────────────────────────────────────────────────────────────┐
│ ← End interview        ▲ Amazon · SDE-2       ⏱ 12:34        │
├────────────────────────────────┬──────────────────────────────┤
│ PROBLEM                        │  language ▾ python   [Run ▶]│
│ ────────────────────────────── │  ┌──────────────────────┐    │
│ Two Sum                        │  │                      │    │
│ Given an array of integers…    │  │  Code editor (CM6)   │    │
│                                │  │                      │    │
│ [Difficulty pill]              │  └──────────────────────┘    │
│                                │  STDIN                       │
│ ────────────────────────────── │  ┌────────────────┐          │
│ INTERVIEWER                    │  └────────────────┘          │
│ ┌─────────────────────────────┐│  OUTPUT                      │
│ │ 🧑 "Take a moment to read.  ││  ┌────────────────┐          │
│ │     Walk me through your    ││  └────────────────┘          │
│ │     approach when ready."   ││                              │
│ └─────────────────────────────┘│                              │
│ ┌─────────────────────────────┐│                              │
│ │ 😀 You: "My first thought   ││                              │
│ │     is to use a hash map…"  ││                              │
│ └─────────────────────────────┘│                              │
│ [type your reply…]      [Send] │                              │
├────────────────────────────────┴──────────────────────────────┤
│  [Ask for hint]  [I'm done — ready for review]                │
└───────────────────────────────────────────────────────────────┘
```

- Left pane (55%): problem statement at top, then the chat transcript below
- Right pane (45%): CodeMirror + stdin/output (reuse `practice-terminal.tsx`
  — don't duplicate)
- Both panes scroll independently
- Bottom bar: two action chips ("Ask for hint", "I'm done — ready for review")

**Streaming:** AI responses stream token-by-token (SSE). Typed replies send
immediately. The transcript stays on screen the whole session.

### 6.4 Feedback report

Same layout as the Stitch design pack mock (see `design/stitch-v2/interview_feedback_desktop/`):

- Big score ring (0–100) with 4-arc breakdown
- Verdict pill (Likely Pass / Borderline / Needs Work) + 1-sentence AI summary
- 4 rubric cards (Correctness · Communication · Optimality · Edge Cases) each with:
  - Sub-score (0–100)
  - 3 bullet-point notes
  - A quote from the transcript as evidence
- Weak topics chip row + primary "Added to Revise" confirmation
- Transcript accordion (collapsible, grouped by section if we can infer them)
- Audio playback: N/A in text-first MVP
- Retry / back to lobby buttons

### 6.5 History

Simple grid of cards. Columns: date (relative), company or topic, overall
score (color-coded), duration, "View feedback" link.

---

## 7. Data model additions

The schema already has `mock_interviews` from Step 0 — reuse. Confirm fields:

```
mock_interviews (existing — see src/db/schema.ts §MockInterview)
  id, userId, mode, companyId?, topic?, role,
  durationMin, status (scheduled|in_progress|completed|cancelled),
  startedAt, endedAt,
  transcript (JSON array of {role, text, ts}),
  audioUrl? (null in text-first),
  feedback (JSON: {correctness, communication, optimality, edgeCases,
                   verdict, summary, rubric: [{criterion, score, note, quote}]}),
  overallScore,
  weakTopics[],
  suggestedQuestionIds[],
  createdAt
```

**New fields to add (migration):**

```
mock_interviews
  + questionId uuid  references questions(id)  -- the single problem used
  + modelName text   -- which Claude model powered this (audit trail)
  + usageTokensIn int, usageTokensOut int  -- cost tracking
  + endedReason text  -- "user_ended" | "time_up" | "error"
```

No other table changes needed.

---

## 8. Backend architecture

### 8.1 tRPC procedures

New router `src/server/routers/mock.ts`:

| Procedure | Shape | Behavior |
|---|---|---|
| `mock.lobbyData` | → `{ companies: Company[], hasProgressData: boolean, recent: MockHistoryRow[] }` | Everything the lobby needs in one query |
| `mock.start` | `{ mode, companyId?, role?, durationMin }` → `{ sessionId, question, interviewerOpener }` | Picks the question (algorithm from §5), creates a `mock_interviews` row with status=`in_progress`, calls Claude for the opener |
| `mock.getSession` | `{ sessionId }` → `{ session, question, transcript }` | For resuming or loading the live room |
| `mock.sendMessage` | `{ sessionId, text }` → streamed `{ delta, done }` events | Append user turn, stream Claude's response, append AI turn when complete. Uses tRPC subscriptions or an SSE route. |
| `mock.askForHint` | `{ sessionId }` → streamed response | Explicit hint — different system prompt turn so AI gives a leading question not the answer |
| `mock.end` | `{ sessionId }` → `{ feedback }` | Sets `status=completed`, `endedAt=NOW()`, kicks off feedback (synchronous or background) |
| `mock.getFeedback` | `{ sessionId }` → `Feedback` | Poll for feedback after `end` if async, OR return directly if sync |
| `mock.applyWeakTopics` | `{ sessionId }` → `{ updatedCount }` | Called when user clicks "Added to Revise" (or auto on feedback render) — walks `weakTopics`, finds matching enrolled-sheet questions, sets `revise = TRUE` |
| `mock.history` | → `MockHistoryRow[]` | Grid data for `/mock/history` |
| `mock.getMock` | `{ id }` → full mock + feedback | For viewing a past mock |

**Streaming decision:**

Server-sent events via a Next.js route handler at `/api/mock/stream` is
simpler than tRPC subscriptions and matches how Claude SDK streams. tRPC
procedures handle non-streaming ops; the live chat posts to the SSE route.

### 8.2 Claude integration

**Model:** `claude-opus-4-7` for interviewer + feedback (quality matters more
than cost in the differentiating feature). Fallback env to `claude-sonnet-4-7`
via `MOCK_MODEL` env var for cost experimentation.

**Client:** `src/server/anthropic.ts` — thin wrapper over `@anthropic-ai/sdk`.
Reuse (or create) if not already present from any prior work.

**System prompts:**

1. **Interviewer prompt** (session-long, includes company + question context):
   ```
   You are a senior engineer at <company> conducting an interview for a
   <role> role. The candidate is working on this problem: <problem>.
   Your tone is: encouraging but rigorous. You should:
     - Give the candidate time to think before jumping in
     - Ask clarifying questions when their approach is ambiguous
     - Probe time/space complexity after their first working solution
     - Not give away the answer; offer leading hints when they ask
     - End the interview with a brief statement, not a verdict
   Reply in plain conversational text, 1–3 sentences per turn.
   ```

2. **Hint prompt** (used when user clicks "Ask for hint"):
   ```
   The candidate asked for a hint. Give them ONE leading question or
   observation that points toward the next step without naming the
   data structure or algorithm. Format: a single sentence.
   ```

3. **Feedback prompt** (one-shot after end):
   ```
   You are reviewing a mock interview transcript. Score the candidate on
   four criteria (0-100 each): Correctness, Communication, Optimality,
   Edge Cases. For each, give a short note and quote one line from the
   transcript as evidence. Compute an overall score (weighted average,
   correctness 40%, optimality 25%, edge cases 20%, communication 15%).
   Give a one-sentence verdict ("Likely pass", "Borderline", "Needs work")
   and a one-sentence summary. Identify up to 3 weak topics as tag strings
   that match the questions.tags vocabulary used in the app
   (array/hash-map/two-pointer/sliding-window/stack/queue/linked-list/
   recursion/tree/trie/heap/backtracking/graph/dp/greedy/bit-manipulation).
   Return a JSON object matching this TypeScript type: { … }.
   ```

Enforce JSON via `response_format: { type: "json_object" }` and validate with
Zod on receipt.

### 8.3 Cost + rate limits

Rough per-mock cost estimate (Opus pricing, text-only):
- Interviewer turns: ~20 turns × ~250 tokens avg = 5K tokens in + 5K tokens out
- Feedback: ~5K tokens in (transcript) + ~800 tokens out
- **~$0.15–$0.30 per mock** at current Opus pricing

Rate limits (in-memory per user, same pattern as `runCode`):
- 10 mocks per user per 24 hours (soft)
- 1 mock in-progress per user at a time (hard — new `start` cancels old `in_progress`)
- Max 60 min session length (hard cap)
- 50 message turns per session (hard cap)

**Env var:** `MOCK_MAX_PER_DAY=10`, `MOCK_HARD_TIMEOUT_MIN=60`

### 8.4 Weak topic → Revise mapping

```sql
-- Pseudo:
UPDATE user_question_progress
SET revise = TRUE, revise_flagged_at = NOW(), last_touched_at = NOW()
WHERE user_id = $userId
  AND question_id IN (
    SELECT q.id FROM questions q
    JOIN sheet_questions sq ON sq.question_id = q.id
    JOIN user_sheets us ON us.sheet_id = sq.sheet_id
    WHERE us.user_id = $userId
      AND q.tags && $weakTopics::text[]  -- array overlap
    LIMIT 20
  )
  AND solved = TRUE  -- only re-flag questions they've actually seen
```

Returns `updatedCount` so the UI can show "Added 5 questions to Revise."

---

## 9. Phased rollout (within this feature)

### Phase A — Text-first MVP (this branch)

- Everything in §4–8 for **text** (no voice)
- Deliverables: lobby, live room (text + code), feedback, history
- Depends on: `ANTHROPIC_API_KEY` + existing Piston for the Run button
- Timeline: 2–3 evenings

### Phase B — Voice (future branch)

- Whisper STT (user speaks → text) via OpenAI
- OpenAI TTS or ElevenLabs (AI speaks)
- WebRTC or SSE-based audio streaming
- UI: push-to-talk button in the chat area, waveform visualizer
- Timeline: 1 weekend of work after A lands

### Phase C — Company question seeding (future)

- Hand-curate 20–50 company questions each for the 12 seeded companies
- JSON file + import script (same pattern as `descriptions.json`)
- Removes the "picking from your sheets with company context" fallback

---

## 10. Dependencies to add

```bash
pnpm add @anthropic-ai/sdk zod-to-json-schema
```

(`zod` already installed, `zod-to-json-schema` lets us pass a schema straight
to Claude's structured output.)

Env vars added to `.env.example` and `src/env.ts`:
```
ANTHROPIC_API_KEY=        # already optional in env.ts
MOCK_MODEL=claude-opus-4-7
MOCK_MAX_PER_DAY=10
MOCK_HARD_TIMEOUT_MIN=60
```

---

## 11. Open questions / decisions to lock before build starts

1. **Streaming transport:** SSE route handler (recommended) or tRPC subscriptions?
   My pick: **SSE** — simpler, works with Claude's native streaming, no new tRPC wiring.
2. **Feedback generation:** synchronous (block the end-call ~5s) or async via Inngest?
   My pick: **synchronous** — one Claude call, bounded time, user is waiting.
3. **Company-mode fallback behavior:** silently fall back to sheet picks, or show
   a "Coming soon" banner?
   My pick: **silent fallback + a subtle "Picked based on your sheets" badge** so
   the UX is never broken.
4. **Can user edit code during AI turns?** Yes — editor is always live. Code is
   not sent on every keystroke; it's included in the context when the user
   either runs it or sends a message that mentions code.
5. **Does the "Run" button cost us tokens?** No — Run goes to Piston, same as
   practice terminal. Claude never sees stdout unless the user shares it.

---

## 12. Success criteria (all must be true before PR)

- [ ] `pnpm typecheck` clean on `feat/mock-interview`
- [ ] From `/mock` lobby, user can start both a Company-mode and a
      Progress-based mock
- [ ] Live room streams AI turns smoothly (no visible stalls > 2s)
- [ ] "Ask for hint" returns a single leading sentence, not the answer
- [ ] "End interview" produces structured feedback in < 10 seconds
- [ ] Feedback report shows all 4 rubric cards + verdict + weak topics
- [ ] Clicking the Weak Topics confirmation sets `revise = TRUE` on the
      correct questions (verify in Studio)
- [ ] `/mock/history` shows the completed mock with its score
- [ ] Opening a past mock from history shows the saved transcript + feedback
- [ ] Rate limits enforced (hitting the daily cap returns a clear error)
- [ ] No `ANTHROPIC_API_KEY` set → the lobby shows a clear "Mock interviews
      need an Anthropic API key — add one to .env.local" blocker instead of
      500ing
- [ ] All changes on `feat/mock-interview` branch, no auto-commits by Claude

---

## 13. Out of scope — pointer forward

- Prod Piston hosting on Fly.io (see `memory/piston-hosting.md`) — still TODO,
  but mock-interview doesn't block on it since Piston is already optional
- Deployment to Vercel + Neon prod + Clerk prod — tracked separately,
  user said "deploy later"
- Onboarding wizard — tracked separately
- Notes surface (Tiptap) — tracked separately

---

## Appendix A — Build handoff prompt (paste into a new chat)

> # Task: Build the Mock Interview feature (Step 6) on `feat/mock-interview`
>
> **Read first (in this order):**
> 1. `docs/mock-interview-prd.md` — the full spec you're implementing
> 2. `PROJECT.md` — product-wide spec, stack, non-goals
> 3. `README.md` — folder layout, pnpm scripts
> 4. `src/db/schema.ts` — `mock_interviews` already exists, you'll add fields
> 5. `src/server/routers/dsa.ts` — the house style for a tRPC router
> 6. `src/components/dsa/practice-terminal.tsx` — reuse this on the right pane
> 7. `src/app/(practice)/dsa/practice/[questionId]/practice-view.tsx` — pattern
>    for a fullscreen two-pane route
> 8. `.claude/skills/` — Emil skills available for UI polish
>
> **Workflow:**
> - You're starting from `main` (user confirms up-to-date; both PRs #1 and #2
>   are merged)
> - Cut `feat/mock-interview` before writing any code
> - **Do NOT auto-commit** — the user commits, reviews, pushes
> - Follow Phase A (text-first MVP) only; voice + company seeding deferred
>
> **House rules:**
> - pnpm only
> - Co-author line on every commit (user handles commits; include in message
>   suggestions you print)
> - Tailwind v4 tokens from `src/app/globals.css` — never raw hex
> - Custom easing + 100ms press feedback on buttons (Emil / Apple style)
> - Server-only libs (Anthropic SDK, cheerio etc.) must never ship to client
> - Rate-limit mock starts per the PRD (in-memory `Map`, TODO comment for Redis)
>
> **When done, post:**
> - Clean `git status --short`
> - Summary of files added/changed with 1-line purposes
> - Deviations from the PRD + why (if any)
> - A sample commit message you suggest the user use
>
> Start by posting a short plan of the SSE streaming + weak-topic mapping
> back to the user and wait for a "go" before implementing.
