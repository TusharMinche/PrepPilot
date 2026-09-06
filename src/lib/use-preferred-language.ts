"use client";

import { useCallback, useEffect, useState } from "react";

/*
 * usePreferredLanguage — remembers the user's chosen coding language across
 * questions and across sessions in localStorage.
 *
 * Order of precedence for the initial value:
 *   1. `questionLanguage` — what this specific question was last saved with
 *      (so a Python solution stays Python even if the user prefers C++)
 *   2. localStorage — the last language they picked in any drawer
 *   3. "python" — reasonable default
 *
 * When the user changes language in ANY drawer, we write to localStorage so
 * every future drawer that doesn't have its own saved language picks it up.
 *
 * All localStorage access is guarded — private tabs / blocked storage
 * throw, per the artifact-capabilities guidance.
 */
const KEY = "preppilot:preferred-code-language";

function readPreferred(): string | null {
  try {
    return typeof window === "undefined" ? null : localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

function writePreferred(lang: string) {
  try {
    localStorage.setItem(KEY, lang);
  } catch {
    /* ignore */
  }
}

export function usePreferredLanguage(questionLanguage: string | null) {
  const [language, setLanguageState] = useState<string>(
    () => questionLanguage ?? readPreferred() ?? "python",
  );

  // If localStorage was empty on mount (SSR) but the user has a pref stored,
  // hydrate once on the client. Doesn't clobber a language the question row
  // already had.
  useEffect(() => {
    if (questionLanguage) return;
    const stored = readPreferred();
    if (stored && stored !== language) setLanguageState(stored);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const setLanguage = useCallback((next: string) => {
    setLanguageState(next);
    writePreferred(next);
  }, []);

  return [language, setLanguage] as const;
}
