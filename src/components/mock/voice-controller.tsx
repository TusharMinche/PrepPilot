"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import {
  createSentenceStream,
  speakable,
  type SentenceStream,
} from "@/lib/sentence-stream";
import { useVoicePref } from "@/lib/use-voice-pref";

/*
 * Voice for the mock room — two browser-native edge conversions around the
 * existing text pipeline (no server, no deps):
 *
 *   mic  → SpeechRecognition → onTranscript(text)   (push-to-talk)
 *   SSE deltas → sentence chunks → speechSynthesis  (interviewer voice)
 *
 * Exposed as a hook (`useVoiceController`) the live room calls; it returns a
 * small, referentially-stable API so `sendTurn` can feed deltas in without
 * re-creating callbacks every render.
 */

// ── Minimal Web Speech typings (not in lib.dom) ─────────────────────

export type RecognitionAlternative = { transcript: string };
export type RecognitionResult = {
  isFinal: boolean;
  0: RecognitionAlternative;
  length: number;
};
export type RecognitionEvent = {
  resultIndex: number;
  results: ArrayLike<RecognitionResult>;
};
export type RecognitionErrorEvent = { error: string };
export interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: RecognitionEvent) => void) | null;
  onerror: ((e: RecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
type RecognitionCtor = new () => Recognition;

export function recognitionCtor(): RecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    SpeechRecognition?: RecognitionCtor;
    webkitSpeechRecognition?: RecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

/**
 * Brave ships the SpeechRecognition constructor but blocks the Google speech
 * service behind it, so every attempt fails with a "network" error. Treat it
 * as unsupported up front rather than offering a mic that can't work.
 */
function isBrave(): boolean {
  return typeof navigator !== "undefined" && "brave" in navigator;
}

export type SttBlockReason = "unsupported" | "brave" | null;

function sttBlockReason(): SttBlockReason {
  if (!recognitionCtor()) return "unsupported";
  if (isBrave()) return "brave";
  return null;
}

export const STT_BLOCK_MESSAGE: Record<Exclude<SttBlockReason, null>, string> = {
  unsupported:
    "Voice input isn't supported in this browser — use Chrome, Edge or Safari.",
  brave:
    "Brave blocks the speech-recognition service — use Chrome, Edge or Safari to talk. AI voice still works here.",
};

// Feature detection as an external store: "not supported" on the server and
// during hydration, the real answer right after — no mismatch.
const noopSubscribe = () => () => {};

/** Browser speech capabilities. Shared by the lobby and the live room. */
export function useSpeechSupport() {
  const sttBlocked = useSyncExternalStore<SttBlockReason>(
    noopSubscribe,
    sttBlockReason,
    () => "unsupported",
  );
  const tts = useSyncExternalStore(
    noopSubscribe,
    () => typeof window !== "undefined" && "speechSynthesis" in window,
    () => false,
  );
  return { stt: sttBlocked === null, sttBlocked, tts };
}

/**
 * Best available English voice. Prefers the natural/neural voices that ship
 * with Chrome, Edge and macOS; falls back to any English voice, then default.
 */
function pickVoice(): SpeechSynthesisVoice | null {
  const voices = window.speechSynthesis.getVoices();
  const en = voices.filter((v) => v.lang.toLowerCase().startsWith("en"));
  const preferred = [
    /natural/i, // Edge "Microsoft Aria Online (Natural)"
    /google us english/i,
    /samantha/i,
    /ava|allison|susan/i,
    /google uk english female/i,
  ];
  for (const re of preferred) {
    const v = en.find((x) => re.test(x.name));
    if (v) return v;
  }
  return en.find((v) => v.lang === "en-US") ?? en[0] ?? null;
}

export async function micPermissionState(): Promise<PermissionState | "unknown"> {
  try {
    const p = await navigator.permissions.query({
      name: "microphone" as PermissionName,
    });
    return p.state;
  } catch {
    return "unknown"; // Safari/Firefox may not support querying the mic
  }
}

export type VoiceController = ReturnType<typeof useVoiceController>;

export function useVoiceController({
  onTranscript,
}: {
  /** Final recognized text after a push-to-talk release. */
  onTranscript: (text: string) => void;
}) {
  const support = useSpeechSupport();
  const { enabled: ttsEnabled, setEnabled, setIfUnset } = useVoicePref();

  // ── STT state ──
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState("");
  const recRef = useRef<Recognition | null>(null);
  const finalRef = useRef("");
  const interimRef = useRef("");
  const discardRef = useRef(false);
  const onTranscriptRef = useRef(onTranscript);
  useEffect(() => {
    onTranscriptRef.current = onTranscript;
  }, [onTranscript]);

  // ── TTS state ──
  const [speaking, setSpeaking] = useState(false);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const pendingUtterances = useRef(0);
  const generation = useRef(0); // bumps on cancel so stale onend can't flip state
  const streamRef = useRef<SentenceStream | null>(null);
  const replyIdRef = useRef<string | null>(null);
  const enabledRef = useRef(ttsEnabled);
  useEffect(() => {
    enabledRef.current = ttsEnabled;
  }, [ttsEnabled]);

  // Voices load asynchronously in Chrome; prime the list so the first reply
  // doesn't fall back to the default voice.
  useEffect(() => {
    if (!support.tts) return;
    const synth = window.speechSynthesis;
    synth.getVoices();
    const prime = () => synth.getVoices();
    synth.addEventListener?.("voiceschanged", prime);
    return () => {
      synth.removeEventListener?.("voiceschanged", prime);
      synth.cancel(); // leaving the room stops the interviewer mid-sentence
    };
  }, [support.tts]);

  // ── TTS ──────────────────────────────────────────────────────────

  const cancelSpeech = useCallback(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    generation.current++;
    pendingUtterances.current = 0;
    streamRef.current = null;
    replyIdRef.current = null;
    window.speechSynthesis.cancel();
    setSpeaking(false);
    setSpeakingId(null);
  }, []);

  const enqueue = useCallback((chunk: string, id: string | null) => {
    const text = speakable(chunk);
    if (!text) return;
    const gen = generation.current;
    const u = new SpeechSynthesisUtterance(text);
    u.rate = 1.05;
    u.pitch = 1;
    u.lang = "en-US";
    const v = pickVoice();
    if (v) u.voice = v;
    const settle = () => {
      if (gen !== generation.current) return;
      pendingUtterances.current = Math.max(0, pendingUtterances.current - 1);
      if (pendingUtterances.current === 0 && !streamRef.current) {
        setSpeaking(false);
        setSpeakingId(null);
      }
    };
    u.onend = settle;
    u.onerror = settle;
    pendingUtterances.current++;
    setSpeaking(true);
    setSpeakingId(id);
    window.speechSynthesis.speak(u);
  }, []);

  /**
   * A new interviewer reply is starting to stream. Spoken when the AI-voice
   * preference is on, or always with `force` (the voice call).
   */
  const beginReply = useCallback(
    (id: string, opts?: { force?: boolean }) => {
      if (!support.tts || (!enabledRef.current && !opts?.force)) return;
      cancelSpeech();
      streamRef.current = createSentenceStream();
      replyIdRef.current = id;
    },
    [support.tts, cancelSpeech],
  );

  /** Feed a streamed delta; complete sentences are spoken immediately. */
  const consumeIncomingDelta = useCallback(
    (delta: string) => {
      const s = streamRef.current;
      if (!s) return;
      for (const sentence of s.push(delta)) enqueue(sentence, replyIdRef.current);
    },
    [enqueue],
  );

  /**
   * Reply finished (or failed). Speaks the tail. Returns true if this reply
   * was being read aloud, so the room can badge the turn.
   */
  const endReply = useCallback((): boolean => {
    const s = streamRef.current;
    if (!s) return false;
    const id = replyIdRef.current;
    const tail = s.flush();
    streamRef.current = null;
    for (const sentence of tail) enqueue(sentence, id);
    if (pendingUtterances.current === 0) {
      setSpeaking(false);
      setSpeakingId(null);
    }
    return true;
  }, [enqueue]);

  /** ▶ replay of a whole turn. Works whether or not auto-voice is on. */
  const speakText = useCallback(
    (text: string, id: string) => {
      if (!support.tts) return;
      cancelSpeech();
      const s = createSentenceStream();
      for (const sentence of [...s.push(text), ...s.flush()]) enqueue(sentence, id);
    },
    [support.tts, cancelSpeech, enqueue],
  );

  const setTtsEnabled = useCallback(
    (on: boolean) => {
      setEnabled(on);
      if (!on) cancelSpeech();
    },
    [setEnabled, cancelSpeech],
  );

  // ── STT (push-to-talk) ───────────────────────────────────────────

  const pushToTalkPress = useCallback(() => {
    const Ctor = recognitionCtor();
    if (!Ctor || recRef.current) return;
    cancelSpeech(); // barge-in: talking over the interviewer stops it

    const r = new Ctor();
    r.lang = "en-US";
    r.interimResults = true;
    // continuous=true so a natural pause mid-thought doesn't end the
    // utterance while the button is still held; release calls stop().
    r.continuous = true;
    finalRef.current = "";
    interimRef.current = "";
    discardRef.current = false;

    r.onresult = (e) => {
      let finals = "";
      let partial = "";
      for (let i = 0; i < e.results.length; i++) {
        const res = e.results[i];
        if (res.isFinal) finals += res[0].transcript;
        else partial += res[0].transcript;
      }
      finalRef.current = finals;
      interimRef.current = partial;
      setInterim((finals + " " + partial).trim());
    };

    r.onerror = (e) => {
      if (e.error === "aborted") return;
      if (e.error === "no-speech") {
        toast("Didn't catch that", {
          description: "Hold the mic (or Space) while you talk.",
        });
        return;
      }
      if (e.error === "audio-capture") {
        toast.error("No microphone found. Plug one in or check your input device.");
        return;
      }
      if (e.error === "network") {
        toast.error("Speech recognition needs a network connection in this browser.");
        return;
      }
      if (e.error === "not-allowed" || e.error === "service-not-allowed") {
        discardRef.current = true;
        void micPermissionState().then((state) => {
          if (state === "prompt") return; // dismissed — they can try again
          toast.error("Microphone access is blocked", {
            description:
              "Click the lock / site-settings icon in the address bar, allow Microphone, then reload.",
            action: {
              label: "How",
              onClick: () =>
                window.open(
                  "https://support.google.com/chrome/answer/2693767",
                  "_blank",
                  "noopener,noreferrer",
                ),
            },
            duration: 10_000,
          });
        });
        return;
      }
      toast.error(`Voice input error: ${e.error}`);
    };

    r.onend = () => {
      recRef.current = null;
      setListening(false);
      setInterim("");
      if (discardRef.current) return;
      const text = `${finalRef.current} ${interimRef.current}`
        .replace(/\s+/g, " ")
        .trim();
      if (text) {
        // First successful dictation = the user is opting into voice; turn
        // the interviewer's voice on unless they've already chosen.
        setIfUnset(true);
        onTranscriptRef.current(text);
      }
    };

    try {
      r.start();
      recRef.current = r;
      setListening(true);
      setInterim("");
    } catch {
      recRef.current = null;
    }
  }, [cancelSpeech, setIfUnset]);

  /** Release: stop listening; the final text arrives via onTranscript. */
  const pushToTalkRelease = useCallback(() => {
    recRef.current?.stop();
  }, []);

  /** Esc: stop and throw the utterance away. */
  const cancelListening = useCallback(() => {
    if (!recRef.current) return;
    discardRef.current = true;
    recRef.current.abort();
  }, []);

  useEffect(() => () => recRef.current?.abort(), []);

  return {
    sttSupported: support.stt,
    sttBlocked: support.sttBlocked,
    ttsSupported: support.tts,
    listening,
    interim,
    speaking,
    speakingId,
    ttsEnabled,
    setTtsEnabled,
    pushToTalkPress,
    pushToTalkRelease,
    cancelListening,
    beginReply,
    consumeIncomingDelta,
    endReply,
    speakText,
    cancelSpeech,
  };
}
