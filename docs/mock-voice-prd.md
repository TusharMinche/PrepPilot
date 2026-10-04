# PRD — Mock Interview: Voice (Phase B)

**Owner:** Tushar · **Status:** Draft, ready to build · **Target branch:** `feat/mock-voice`
**Parent:** Phase B of `docs/mock-interview-prd.md` (after Phase A — text MVP — is merged).

---

## 1. Context

The text-first mock interview is built on `feat/mock-interview`:
candidate types + runs code, interviewer streams responses, feedback at end.
Voice turns the live room into something closer to a real interview — talk,
listen, think — without touching the backend.

The entire text pipeline stays. Voice is **two edge-conversions**:

- **Microphone → text** before the message hits our SSE endpoint
- **Streamed text → speaker** as the AI's reply arrives

Zero new servers, zero new paid services, zero schema changes.

---

## 2. Goals

1. In the live mock room the user can **talk** to the AI interviewer and
   **hear** the AI's responses back, using in-browser speech APIs.
2. Toggling voice on/off is one click; text input stays available at all
   times so the user can switch mid-interview.
3. **Push-to-talk** by default — hold the mic button (or hold `Space`) to
   speak, release to send. Deliberate, no false triggers.
4. AI speech starts playing within ~500 ms of the first streamed token
   (sentence-chunked, not wait-for-full-reply).
5. Transcript labels each turn as **spoken** or **typed** so the user can
   see what the recognizer heard.
6. Fails gracefully in browsers without `SpeechRecognition` (Firefox) —
   voice toggle shows "Not supported in this browser" and stays disabled.

## 3. Non-goals (voice, this branch)

- Whisper / OpenAI STT (Phase B.2 if browser STT quality isn't enough)
- ElevenLabs / OpenAI TTS (Phase B.2)
- Audio file recording / upload to R2 (needs server audio; browser-only
  mode produces nothing uploadable)
- Multi-language speech recognition (English only for MVP)
- Voice activity detection / auto-end-of-speech (push-to-talk sidesteps it)
- Voice during the feedback report, lobby, or anywhere outside `/mock/[id]`

---

## 4. UX changes

### 4.1 Live room — new UI pieces

Below the existing chat composer (where the "type your reply…" input lives):

```
┌────────────────────────────────────────────────────────────┐
│  INTERVIEWER                                                │
│  ┌────────────────────────────────────────────────────┐    │
│  │ 🧑 AI: "Walk me through your approach."            │    │
│  │                                             ▶ play │    │
│  └────────────────────────────────────────────────────┘    │
│  ┌────────────────────────────────────────────────────┐    │
│  │ 🎤 You (spoken): "I'd use a hash map…"             │    │
│  └────────────────────────────────────────────────────┘    │
│  [ type your reply…                              ] [Send]  │
│  ┌─────────────────────────────────────────────────────┐   │
│  │  🎤 Hold to speak  (Space)       🔈 AI voice ON    │   │
│  │  ░░░░░░░░░░░ (waveform / "listening…" state)        │   │
│  └─────────────────────────────────────────────────────┘   │
└────────────────────────────────────────────────────────────┘
```

- **Mic button** — hold to record, release to send. Mobile: tap-and-hold.
  While held: button pulses, state text reads "Listening…".
- **"AI voice ON" toggle** — enables/disables TTS of AI replies. User
  preference persisted in `localStorage` (same pattern as `use-preferred-language.ts`).
- **Waveform** — simple pulse animation (CSS-only, no AudioContext needed).
  Shows "Listening…" while mic is held and "Speaking…" while TTS is playing.
- **Keyboard shortcut** — `Space` (hold) when the chat input is not focused
  = push-to-talk. Shown as a kbd hint on the button.
- **▶ play** mini-icon on each AI turn — replays that turn's TTS. Hidden
  if voice is off.
- **Turn labels** — small badges on transcript rows: `🎤 (spoken)` on
  user turns dictated via mic, nothing on typed turns, speaker icon on
  AI turns that were spoken aloud.

### 4.2 Permission request

First time the user holds the mic button, the browser prompts for mic
access. We handle three outcomes:

- **Granted** — proceed normally, remember with `localStorage` so the next
  session starts in voice mode
- **Denied** — show a Sonner toast with a link to the browser's site
  settings, keep voice disabled
- **Dismissed** — no state change, user can click again later

### 4.3 Browser support fallback

- `SpeechRecognition` missing (Firefox): mic button renders disabled with
  a tooltip "Voice input not supported in this browser — use Chrome/Edge/Safari"
- `speechSynthesis` missing (extremely rare): AI voice toggle disabled
  with a similar tooltip
- Both work independently — if STT is unsupported but TTS works, the user
  can still *listen* to the AI, they just type their replies

---

## 5. Technical approach

### 5.1 Browser APIs — free, in-browser

**Speech recognition (STT):**
```ts
const r = new (window.SpeechRecognition || window.webkitSpeechRecognition)();
r.lang = "en-US";
r.interimResults = true;      // show live partial transcript
r.continuous = false;         // push-to-talk, single utterance per press
r.onresult = (e) => { … }
r.onerror = (e) => { … }
r.start();   // on mic press
r.stop();    // on release — fires onresult with the final
```

**Speech synthesis (TTS):**
```ts
const u = new SpeechSynthesisUtterance(sentence);
u.rate = 1.05;    // slightly brisk, interview tempo
u.pitch = 1.0;
u.voice = pickVoice();  // best available English voice
speechSynthesis.speak(u);
```

**Sentence chunking** — the SSE stream delivers text deltas. We buffer
deltas and flush each complete sentence to `speechSynthesis.speak()` so
TTS starts mid-response, not after. Sentence boundary = `[.?!]\s` or a
`done` event.

### 5.2 Where it plugs in

Live room (`src/app/(practice)/mock/[sessionId]/live-room.tsx`) consumes
the SSE stream today. The voice layer wraps that:

```
┌──────────────────────────────────────────────────────┐
│  <VoiceController>                                   │
│    ├── mic → recognizer → setComposerText + autosend │
│    └── onIncomingDelta → sentenceBuffer → tts.speak  │
└──────────────────────────────────────────────────────┘
```

A new client component `src/components/mock/voice-controller.tsx`:
- Owns the `SpeechRecognition` lifecycle
- Owns the `SpeechSynthesisUtterance` queue
- Exposes a small API consumed by `live-room.tsx`: `{ isListening,
  isSpeaking, toggleEnabled, pushToTalkPress, pushToTalkRelease,
  consumeIncomingDelta, cancelCurrent }`

### 5.3 No backend changes

- SSE endpoint unchanged
- `mock_interviews.audioUrl` stays null (browser-only mode produces no file)
- Transcript JSON already stores `role` + `text` + `ts`; add an optional
  `inputMode: "spoken" | "typed"` field on candidate turns via existing
  JSONB — no migration (JSONB is flexible)

### 5.4 Dependencies

**Zero new npm packages.** Everything is browser-native.

- `localStorage` for the voice-on preference (same wrapper pattern as
  `use-preferred-language.ts`)
- Prefers-reduced-motion suppresses the waveform pulse (already honored
  globally)

### 5.5 Code additions

| File | ~LOC | Purpose |
|---|---|---|
| `src/components/mock/voice-controller.tsx` | 200 | Owns both browser APIs, exposes the small controller API |
| `src/components/mock/mic-button.tsx` | 80 | Push-to-talk button with press/release handlers + animation |
| `src/components/mock/waveform-pulse.tsx` | 40 | CSS-only pulse / listening indicator |
| `src/lib/use-voice-pref.ts` | 25 | localStorage wrapper (ON/OFF, mirror `use-preferred-language.ts`) |
| `src/lib/sentence-stream.ts` | 50 | Pure function: deltas → sentence chunks for TTS |
| **Modifies:** `src/app/(practice)/mock/[sessionId]/live-room.tsx` | ~80 lines added | Wire mic button + TTS consumer into the existing SSE loop |
| **Modifies:** `src/components/mock/` transcript rendering | ~20 lines | Show input-mode badges on turns |

Total: ~500 LOC net, 2 modified files, 5 new files.

### 5.6 Space-bar push-to-talk edge cases

- Hold `Space` only when the chat input is **not** focused (so typing
  spaces in a reply doesn't trigger STT)
- `preventDefault` on the Space keydown while active so the page doesn't
  scroll
- Release triggers send automatically; Esc cancels the recording

---

## 6. Known limitations (ship with these; upgrade in B.2)

- **Robotic TTS voices.** `speechSynthesis` quality varies by OS. Most
  Macs have "Samantha" or "Alex" — passable. Windows voices are rougher.
- **Jargon mis-recognition.** "DP", "O(n)", "heap" sometimes come out
  wrong. Users can edit the recognized text in the composer before send
  (we don't auto-send on mic release — we fill the composer and let the
  user review/edit if desired, then click Send).

   Wait — re-check: §4.1 says "release to send" (auto-send). Let's hedge:
  **release pastes into composer, user hits Send (or Enter) to confirm.**
  Extra one-click, saves re-recording when STT mishears a technical term.
  This single decision materially improves the voice experience and should
  stay even if we move to Whisper later.

- **Firefox:** no `SpeechRecognition`. See §4.3 fallback.

---

## 7. Phased rollout

### Phase B.1 — Push-to-talk + browser APIs (this branch)

Everything in §4–5. Target: 1 evening (~500 LOC, 7 files touched).

### Phase B.2 — Continuous mode + optional server STT/TTS (future)

- Continuous-mode toggle (hands-free; silence detection + 1.5s pause triggers send)
- Optional Whisper backend for better accuracy on jargon
- Optional OpenAI TTS (nova / shimmer) for natural voice
- Per-user prefs: STT provider (browser | Whisper), TTS provider (browser | OpenAI)
- Audio-file capture + R2 upload for playback in Feedback page

Deferred until B.1 is used enough to know whether browser APIs are
good enough.

---

## 8. Success criteria

- [ ] `pnpm typecheck` clean
- [ ] On Chrome: hold mic button → say "Walk me through your approach"
      → text appears in composer → click Send → AI replies and speaks aloud
- [ ] Space-bar push-to-talk works when input is not focused
- [ ] AI's streamed response starts speaking within ~500ms of first token
- [ ] Toggle "AI voice OFF" → next AI reply does not auto-speak; ▶ play
      icon still works per-turn
- [ ] Turn labels show `🎤 spoken` on dictated turns
- [ ] On Firefox: mic button disabled with tooltip; TTS still works
- [ ] Mic permission denial shows a helpful toast with site-settings link
- [ ] Preference persists across page reload (localStorage)
- [ ] `prefers-reduced-motion`: waveform pulse disabled, static icon used
- [ ] No new npm deps
- [ ] All work on `feat/mock-voice`, no auto-commits from Claude

---

## 9. Open questions (lock before build)

1. **Auto-send on mic release, or paste-into-composer-and-let-user-review?**
   My pick: **paste-into-composer**. STT mishears often; a 1-click confirm
   is the right default. (This updates §4.1 from "release to send".)
2. **TTS reads the AI's full reply, or truncates long ones?**
   My pick: **full**, with a stop button that appears while speaking. Users
   can hit it to interrupt.
3. **Code snippets in AI replies — read aloud or skip?**
   My pick: **skip** code blocks (anything inside backticks). TTS reading
   code is painful. Say "The interviewer shared a code snippet — see the
   chat." instead.
4. **Default voice state on first visit — ON or OFF?**
   My pick: **OFF**. Users opt in via toggle so we don't surprise them
   with audio.

---

## 10. Out of scope — pointer forward

- Phase C — company question seeding (still deferred from Phase A)
- Prod Piston hosting
- Deployment to Vercel + Neon + Clerk prod + Resend prod + Inngest cloud
- Everything else in [PROJECT.md §9](../PROJECT.md) past Step 6

---

## Appendix A — Build handoff prompt (paste into a new chat)

> # Task: Build Mock Interview Voice (Phase B.1) on `feat/mock-voice`
>
> **Read first (in this order):**
> 1. `docs/mock-voice-prd.md` — the full spec you're implementing
> 2. `docs/mock-interview-prd.md` — parent PRD for context (Phase A, text)
> 3. `PROJECT.md` — product-wide spec, stack, non-goals
> 4. `README.md` — folder layout, pnpm scripts
> 5. `src/app/(practice)/mock/[sessionId]/live-room.tsx` — the live room
>    you're adding voice to
> 6. `src/app/api/mock/stream/route.ts` — the existing SSE endpoint; you
>    reuse it unchanged
> 7. `src/lib/use-preferred-language.ts` — the localStorage pattern to copy
>    for the voice-on preference
> 8. `src/db/schema.ts` — `mock_interviews` already exists; **do NOT change
>    the schema** — the transcript JSONB accepts the new `inputMode` field
>    without a migration
> 9. `.claude/skills/` — Emil skills available for the mic/waveform polish
>
> **Workflow:**
> - User confirms `feat/mock-interview` is merged to `main` before you
>   start — check `git log origin/main..HEAD` and `git status` before
>   cutting the branch
> - Cut `feat/mock-voice` from a clean, up-to-date `main`
> - **Do NOT auto-commit** — user commits, reviews, pushes
> - Follow Phase B.1 only — browser Web Speech, push-to-talk, no new deps,
>   no server changes
>
> **House rules:**
> - pnpm only, no new npm deps for this branch
> - Co-author line on every commit message you suggest
> - Tailwind v4 tokens from `src/app/globals.css` — never raw hex
> - Custom easing + 100ms press feedback on the mic button
> - Prefers-reduced-motion suppresses the waveform pulse
> - Mic button: hold-to-talk, with Space keyboard shortcut when the input
>   is not focused
> - Mic release pastes recognized text into the composer — user clicks
>   Send to confirm (per PRD §9 decision)
> - TTS skips code blocks inside backticks
> - TTS default is OFF on first visit; user opts in via toggle
> - All localStorage access guarded with try/catch (private tabs throw)
> - Firefox / no-SpeechRecognition: button disabled with a tooltip
>
> **When done, post:**
> - Clean `git status --short`
> - Summary of files added/changed with 1-line purposes
> - A sample commit message you suggest the user use
> - Any deviations from the PRD + why
>
> Start by posting a short plan of the sentence-stream chunking + the
> SpaceBar focus-trap logic back to the user and wait for a "go" before
> implementing.
