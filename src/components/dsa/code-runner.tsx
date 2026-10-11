"use client";

import { useEffect, useMemo, useState } from "react";
import CodeMirror, { type Extension } from "@uiw/react-codemirror";
import { oneDark } from "@codemirror/theme-one-dark";
import { python } from "@codemirror/lang-python";
import { cpp } from "@codemirror/lang-cpp";
import { java } from "@codemirror/lang-java";
import { javascript } from "@codemirror/lang-javascript";
import { go } from "@codemirror/lang-go";
import { useTheme } from "next-themes";
import { cn } from "@/lib/utils";

/*
 * CodeMirror scratchpad. The in-app code runner was removed when PrepPilot
 * pivoted to LeetCode for execution (see docs/mock-interview-prd.md and the
 * leetcode-sync branch) — this component is now editor-only. It exists so
 * users can jot pseudocode / notes alongside the question and so the mock
 * interviewer can inspect their draft without needing to execute it.
 *
 * Two callers:
 *   - PracticeTerminal (practice route) — persists to user_question_progress
 *   - the mock live room — ephemeral scratchpad shared with the AI as context
 */
const LANGS = ["python", "cpp", "java", "javascript", "typescript", "go"];

/** Resolve the CodeMirror language extension; `[]` falls back to plain text. */
function languageExtension(language: string): Extension[] {
  switch (language) {
    case "python":
      return [python()];
    case "cpp":
      return [cpp()];
    case "java":
      return [java()];
    case "javascript":
      return [javascript()];
    case "typescript":
      return [javascript({ typescript: true })];
    case "go":
      return [go()];
    default:
      return [];
  }
}

/**
 * Kept for the Mock router's wire type — it still reports the user's draft
 * language back to callers even though we no longer execute. Callers can
 * ignore the structure if they don't care about results.
 */
export type RunResult = {
  stdout: string;
  stderr: string;
  exitCode: number;
  timeMs: number;
  language: string;
  version: string;
  ok: boolean;
};

export function CodeRunner({
  code,
  onCodeChange,
  language,
  onLanguageChange,
  actions,
  editorHeight = "340px",
}: {
  code: string;
  onCodeChange: (code: string) => void;
  language: string;
  onLanguageChange: (language: string) => void;
  /** Right-side action chips (Save, Pop to LC, etc.). The caller composes them. */
  actions?: React.ReactNode;
  editorHeight?: string;
}) {
  const { resolvedTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  // Resolve theme only after mount so SSR + first client render agree on the
  // light fallback (otherwise CodeMirror hydrates with the wrong theme class).
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setMounted(true), []);

  const extensions = useMemo(() => languageExtension(language), [language]);
  const theme = mounted && resolvedTheme === "dark" ? oneDark : "light";

  return (
    <div className="flex flex-col gap-3">
      {/* Toolbar — language picker + any caller actions */}
      <div className="flex items-center gap-2">
        <select
          value={language}
          onChange={(e) => onLanguageChange(e.target.value)}
          className={cn(
            "h-8 rounded-md border border-outline-subtle bg-surface-container-low px-2 text-[12px] font-medium text-fg",
            "[transition:border-color_var(--dur-hover)_var(--ease-out)] focus:border-outline focus:outline-none",
          )}
        >
          {LANGS.map((l) => (
            <option key={l} value={l}>
              {l}
            </option>
          ))}
        </select>
        <div className="ml-auto flex items-center gap-2">{actions}</div>
      </div>

      {/* Editor */}
      <div className="overflow-hidden rounded-md border border-outline-subtle">
        <CodeMirror
          value={code}
          onChange={onCodeChange}
          extensions={extensions}
          theme={theme}
          height={editorHeight}
          basicSetup={{
            lineNumbers: true,
            foldGutter: true,
            autocompletion: true,
            indentOnInput: true,
          }}
        />
      </div>
    </div>
  );
}
