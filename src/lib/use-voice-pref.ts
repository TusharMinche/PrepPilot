"use client";

import { useCallback, useSyncExternalStore } from "react";

/*
 * Persisted voice preferences for the mock room, in localStorage:
 *
 *   useVoicePref()     — read the interviewer's replies aloud in TEXT mode
 *                        ("on" | "off" | unset; unset = off, so no surprise
 *                        audio on first visit — first successful dictation
 *                        flips it on via `setIfUnset`)
 *   useCallModePref()  — lobby Format choice: "text" chat or "call"
 *                        (continuous voice call)
 *
 * Built on useSyncExternalStore: the server snapshot is `null` (unset), the
 * client reads storage after hydration — no mismatch, no setState-in-effect.
 * All storage access is guarded (private tabs / blocked storage throw).
 */
const EVENT = "preppilot:voice-pref";

function read<T extends string>(key: string, allowed: readonly T[]): T | null {
  try {
    const v = localStorage.getItem(key);
    return v && (allowed as readonly string[]).includes(v) ? (v as T) : null;
  } catch {
    return null;
  }
}

function write(key: string, v: string) {
  try {
    localStorage.setItem(key, v);
  } catch {
    /* ignore — preference just won't persist */
  }
  // Same-tab subscribers don't get `storage` events; nudge them ourselves.
  window.dispatchEvent(new Event(EVENT));
}

function subscribe(cb: () => void) {
  window.addEventListener("storage", cb);
  window.addEventListener(EVENT, cb);
  return () => {
    window.removeEventListener("storage", cb);
    window.removeEventListener(EVENT, cb);
  };
}

function useStored<T extends string>(key: string, allowed: readonly T[]) {
  return useSyncExternalStore(
    subscribe,
    () => read(key, allowed),
    () => null,
  );
}

const TTS_KEY = "preppilot:mock-voice-tts";
const TTS_VALUES = ["on", "off"] as const;

export function useVoicePref() {
  const stored = useStored(TTS_KEY, TTS_VALUES);
  const setEnabled = useCallback(
    (on: boolean) => write(TTS_KEY, on ? "on" : "off"),
    [],
  );
  const setIfUnset = useCallback((on: boolean) => {
    if (read(TTS_KEY, TTS_VALUES) === null) write(TTS_KEY, on ? "on" : "off");
  }, []);
  return { enabled: stored === "on", isUnset: stored === null, setEnabled, setIfUnset };
}

const MODE_KEY = "preppilot:mock-format";
const MODE_VALUES = ["text", "call"] as const;
export type MockFormat = (typeof MODE_VALUES)[number];

export function useCallModePref() {
  const stored = useStored(MODE_KEY, MODE_VALUES);
  const setFormat = useCallback((f: MockFormat) => write(MODE_KEY, f), []);
  return { format: (stored ?? "text") as MockFormat, setFormat };
}
