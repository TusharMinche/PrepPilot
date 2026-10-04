"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { recognitionCtor, type Recognition } from "./voice-controller";

/*
 * useVoiceCall — the continuous-listening half of the mock voice call.
 *
 * The browser's SpeechRecognition runs (free, on-device / browser service)
 * whenever `active` is true; the AI is only contacted when we decide the
 * candidate has finished a turn — "endpointing":
 *
 *   - every recognition result resets a silence timer
 *   - ~1.6s of silence after real speech  → the turn is sent
 *   - trailing filler ("um", "so", "let me think") → wait ~2.8s instead
 *   - fewer than 3 words ("yes", "okay")  → wait ~2.6s, then send anyway
 *   - pure filler ("um", "hmm")           → dropped, never sent
 *
 * `holdSend` (an interviewer reply is in flight) never drops speech: the
 * text keeps accumulating and is sent as ONE turn once the hold lifts — no
 * extra AI calls for things said while the interviewer was thinking.
 *
 * Deactivating (interviewer speaking, coding phase, muted…) stops the
 * recognizer — the caller pauses the mic while TTS plays so the AI never
 * hears its own voice. Re-activation waits a short echo tail before
 * listening again. Chrome ends continuous sessions on its own every so
 * often; we transparently restart (throttled) while still active.
 */

const SILENCE_MS = 1600;
const SILENCE_AFTER_FILLER_MS = 2800;
const SILENCE_SHORT_MS = 2600;
const RESUME_DELAY_MS = 450; // let the speaker's echo tail die out
const MIN_WORDS = 3;

const TRAILING_FILLER =
  /\b(um+|uh+|erm+|hmm+|so|and|but|or|like|because|basically|let me think|let's see|i think|i guess|maybe|then)[\s.,]*$/i;
const PURE_FILLER = /^(?:\s*(?:um+|uh+|erm+|hmm+|ah+|mm+)[\s.,!?]*)+$/i;

const words = (t: string) => t.split(/\s+/).filter(Boolean).length;

export type VoiceCallFatal =
  "not-allowed" | "audio-capture" | "network" | "unsupported";

export function useVoiceCall({
  active,
  holdSend,
  onUtterance,
  onFatal,
}: {
  /** Mic should be listening right now. */
  active: boolean;
  /** An AI reply is in flight — keep listening, but don't send yet. */
  holdSend: boolean;
  /** A finished candidate turn, ready to send to the interviewer. */
  onUtterance: (text: string) => void;
  /** Listening can't continue (permission denied, no mic, …). */
  onFatal: (reason: VoiceCallFatal) => void;
}) {
  const [micOn, setMicOn] = useState(false);
  const [caption, setCaption] = useState("");

  const recRef = useRef<Recognition | null>(null);
  const carryRef = useRef(""); // text from earlier recognizer sessions, unsent
  const sessionRef = useRef(""); // current session's text (after `base`)
  const baseRef = useRef(0); // result index already consumed by a send
  const lastLenRef = useRef(0);
  const silenceTimer = useRef<number | null>(null);
  const restartTimer = useRef<number | null>(null);
  const restartsRef = useRef<number[]>([]);
  const readyRef = useRef(false); // endpoint hit during holdSend
  // startRec restarts itself from `onend`; going through a ref avoids a
  // self-referencing callback.
  const startRecRef = useRef<() => void>(() => {});
  const fatalRef = useRef(false);

  const activeRef = useRef(active);
  const holdRef = useRef(holdSend);
  const onUtteranceRef = useRef(onUtterance);
  const onFatalRef = useRef(onFatal);
  useEffect(() => {
    onUtteranceRef.current = onUtterance;
    onFatalRef.current = onFatal;
  }, [onUtterance, onFatal]);

  const currentText = () =>
    `${carryRef.current} ${sessionRef.current}`.replace(/\s+/g, " ").trim();

  const clearSilence = () => {
    if (silenceTimer.current) window.clearTimeout(silenceTimer.current);
    silenceTimer.current = null;
  };

  const clearBuffer = useCallback(() => {
    clearSilence();
    carryRef.current = "";
    sessionRef.current = "";
    baseRef.current = lastLenRef.current;
    readyRef.current = false;
    setCaption("");
  }, []);

  const endpoint = useCallback(() => {
    silenceTimer.current = null;
    const text = currentText();
    if (!text) return;
    if (PURE_FILLER.test(text)) {
      clearBuffer();
      return;
    }
    if (holdRef.current) {
      readyRef.current = true; // send once the interviewer's reply lands
      return;
    }
    clearBuffer();
    onUtteranceRef.current(text);
  }, [clearBuffer]);

  const scheduleEndpoint = useCallback(() => {
    clearSilence();
    const text = currentText();
    if (!text) return;
    const delay = TRAILING_FILLER.test(text)
      ? SILENCE_AFTER_FILLER_MS
      : words(text) < MIN_WORDS
        ? SILENCE_SHORT_MS
        : SILENCE_MS;
    silenceTimer.current = window.setTimeout(endpoint, delay);
  }, [endpoint]);

  const startRec = useCallback(() => {
    if (recRef.current || !activeRef.current || fatalRef.current) return;
    const Ctor = recognitionCtor();
    if (!Ctor) {
      fatalRef.current = true;
      onFatalRef.current("unsupported");
      return;
    }
    const r = new Ctor();
    r.lang = "en-US";
    r.continuous = true;
    r.interimResults = true;
    sessionRef.current = "";
    baseRef.current = 0;
    lastLenRef.current = 0;

    r.onresult = (e) => {
      lastLenRef.current = e.results.length;
      let t = "";
      for (let i = baseRef.current; i < e.results.length; i++) {
        t += e.results[i][0].transcript;
      }
      sessionRef.current = t.trim();
      setCaption(currentText());
      scheduleEndpoint();
    };
    r.onerror = (e) => {
      if (e.error === "no-speech" || e.error === "aborted") return;
      if (
        e.error === "not-allowed" ||
        e.error === "service-not-allowed" ||
        e.error === "audio-capture" ||
        e.error === "network"
      ) {
        fatalRef.current = true;
        onFatalRef.current(
          e.error === "service-not-allowed"
            ? "not-allowed"
            : (e.error as VoiceCallFatal),
        );
      }
    };
    r.onend = () => {
      recRef.current = null;
      // Fold this session's words into the carry so a restart (or a pause
      // for the interviewer) doesn't lose a half-finished sentence.
      carryRef.current = currentText();
      sessionRef.current = "";
      baseRef.current = 0;
      lastLenRef.current = 0;
      setMicOn(false);
      if (!activeRef.current || fatalRef.current) return;
      // Throttle restarts so a failing recognizer can't spin.
      const now = Date.now();
      restartsRef.current = restartsRef.current.filter((t) => now - t < 10_000);
      restartsRef.current.push(now);
      const delay = restartsRef.current.length > 6 ? 3000 : 250;
      restartTimer.current = window.setTimeout(() => startRecRef.current(), delay);
    };

    try {
      r.start();
      recRef.current = r;
      setMicOn(true);
    } catch {
      recRef.current = null;
    }
  }, [scheduleEndpoint]);

  useEffect(() => {
    startRecRef.current = startRec;
  }, [startRec]);

  // Start / stop with `active`.
  useEffect(() => {
    activeRef.current = active;
    if (active) {
      fatalRef.current = false;
      const t = window.setTimeout(() => {
        startRec();
        // Speech buffered before a pause resumes its countdown now.
        scheduleEndpoint();
      }, RESUME_DELAY_MS);
      return () => window.clearTimeout(t);
    }
    clearSilence();
    if (restartTimer.current) window.clearTimeout(restartTimer.current);
    recRef.current?.stop(); // stop (not abort) so pending words finalize
  }, [active, startRec, scheduleEndpoint]);

  // Release a turn that ended while the interviewer was still replying.
  useEffect(() => {
    holdRef.current = holdSend;
    if (!holdSend && readyRef.current) {
      readyRef.current = false;
      scheduleEndpoint();
    }
  }, [holdSend, scheduleEndpoint]);

  useEffect(
    () => () => {
      activeRef.current = false;
      clearSilence();
      if (restartTimer.current) window.clearTimeout(restartTimer.current);
      recRef.current?.abort();
    },
    [],
  );

  /** Drop anything heard but not yet sent (mute, start coding, leave). */
  const reset = clearBuffer;

  return { micOn, caption, reset };
}
