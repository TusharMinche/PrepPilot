"use client";

import { useEffect, useMemo, useState } from "react";
import CodeMirror, { keymap, Prec, type Extension } from "@uiw/react-codemirror";
import { oneDark } from "@codemirror/theme-one-dark";
import { python } from "@codemirror/lang-python";
import { cpp } from "@codemirror/lang-cpp";
import { java } from "@codemirror/lang-java";
import { javascript } from "@codemirror/lang-javascript";
import { go } from "@codemirror/lang-go";
import { useTheme } from "next-themes";
import { Loader2, Play } from "lucide-react";
import { Button } from "@/components/ui/button";

// Languages the terminal offers. Kept in sync with the CodeMirror language
// extensions below; anything not here falls back to plain-text editing (no
// highlighting) but still runs if Piston knows the language.
const LANGS = ["python", "cpp", "java", "javascript", "go"];

/**
 * Resolve the CodeMirror language extension for a language id. Returns [] for
 * unknown languages so the editor degrades to plain text rather than crashing.
 */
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

export type RunResult = {
  stdout: string;
  stderr: string;
  exitCode: number;
  timeMs: number;
  language: string;
  version: string;
  ok: boolean;
};

// Mac shows ⌘, everything else Ctrl. Computed once — SSR renders the Ctrl
// fallback, corrected on mount.
function isMacPlatform() {
  if (typeof navigator === "undefined") return false;
  return /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
}

/**
 * Stateless code-execution surface: language picker, CodeMirror editor,
 * stdin, output pane, Run button (+ ⌘⏎). Owns no data — the caller holds
 * code/stdin/language/result and decides what Run and persistence mean.
 *
 * Two callers:
 *   - PracticeTerminal (practice route) — persists to user_question_progress
 *   - the mock live room — runs via mock.runCode, never touches progress
 */
export function CodeRunner({
  code,
  onCodeChange,
  stdin,
  onStdinChange,
  language,
  onLanguageChange,
  onRun,
  running,
  result,
  actions,
  editorHeight = "340px",
}: {
  code: string;
  onCodeChange: (code: string) => void;
  stdin: string;
  onStdinChange: (stdin: string) => void;
  language: string;
  onLanguageChange: (language: string) => void;
  onRun: () => void;
  running: boolean;
  result: RunResult | null;
  /** Extra toolbar buttons rendered after Run (e.g. Save). */
  actions?: React.ReactNode;
  editorHeight?: string;
}) {
  const [isMac, setIsMac] = useState(false);
  const [mounted, setMounted] = useState(false);
  // Resolve platform + theme only after mount so SSR and the first client
  // render agree — both start on the Ctrl fallback and the light editor theme.
  // Avoids hydration mismatches on the kbd hint and CodeMirror's theme class.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setIsMac(isMacPlatform()), []);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setMounted(true), []);

  const { resolvedTheme } = useTheme();

  // Cmd/Ctrl+Enter inside the editor triggers Run. Prec.highest so it beats
  // CodeMirror's default keymaps. Rebuilt when the language or run handler
  // changes — cheap for a small practice file, and keeps the handler current
  // without a ref (which the rules-of-hooks lint rejects in render).
  const extensions = useMemo(
    () => [
      ...languageExtension(language),
      Prec.highest(
        keymap.of([
          {
            key: "Mod-Enter",
            run: () => {
              onRun();
              return true;
            },
          },
        ]),
      ),
    ],
    [language, onRun],
  );

  // Until mounted, force the light theme (matches SSR) so hydration agrees;
  // then follow the real resolved theme.
  const editorTheme = mounted && resolvedTheme === "dark" ? oneDark : "light";
  const kbd = isMac ? "⌘⏎" : "Ctrl⏎";

  return (
    <div className="grid gap-3">
      {/* Toolbar */}
      <div className="flex items-center gap-2">
        <select
          value={language}
          onChange={(e) => onLanguageChange(e.target.value)}
          aria-label="Language"
          className="border-outline-subtle bg-surface-low text-fg-variant focus:border-outline rounded-md border px-2 py-1 text-[12px] focus:outline-none"
        >
          {LANGS.map((l) => (
            <option key={l} value={l}>
              {l}
            </option>
          ))}
        </select>

        <div className="ml-auto flex items-center gap-2">
          <Button
            size="sm"
            variant="primary"
            onClick={onRun}
            disabled={running}
            className="gap-1.5"
          >
            {running ? (
              <>
                <Loader2 className="h-3.5 w-3.5 motion-safe:animate-spin motion-reduce:animate-pulse" />
                Running…
              </>
            ) : (
              <>
                <Play className="h-3.5 w-3.5" strokeWidth={2.5} />
                Run
                <kbd className="text-on-primary/70 ml-0.5 font-mono text-[10px]">
                  {kbd}
                </kbd>
              </>
            )}
          </Button>

          {actions}
        </div>
      </div>

      {/* Editor (left) + IO (right) */}
      {/* Container query, not viewport: the pane is user-resizable, so the
          editor/IO split follows the pane's own width (side by side ≥ 36rem). */}
      <div className="@container">
        <div className="grid gap-3 @xl:grid-cols-5">
          {/* Code editor — 60% */}
          <div className="border-outline-subtle overflow-hidden rounded-md border @xl:col-span-3">
            <CodeMirror
              value={code}
              onChange={onCodeChange}
              extensions={extensions}
              theme={editorTheme}
              height={editorHeight}
              basicSetup={{
                lineNumbers: true,
                highlightActiveLine: true,
                foldGutter: false,
              }}
              placeholder="# write code, ⌘⏎ to run"
              className="text-[12.5px]"
            />
          </div>

          {/* Stdin + Output — 40% */}
          <div className="flex flex-col gap-3 @xl:col-span-2">
            <label className="block">
              <div className="text-fg-muted mb-1.5 text-[10px] font-semibold tracking-[0.06em] uppercase">
                Stdin
              </div>
              <textarea
                value={stdin}
                onChange={(e) => onStdinChange(e.target.value)}
                rows={6}
                spellCheck={false}
                placeholder="Input passed to your program…"
                className="border-outline-subtle bg-surface-lowest text-fg placeholder:text-fg-muted focus:border-outline w-full resize-none rounded-md border px-3 py-2 font-mono text-[12px] focus:outline-none"
              />
            </label>

            <div className="flex min-h-0 flex-1 flex-col">
              <div className="text-fg-muted mb-1.5 text-[10px] font-semibold tracking-[0.06em] uppercase">
                Output
              </div>
              <OutputPane result={result} pending={running} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Read-only output pane. Empty state before the first run; stdout in default
 * fg, stderr in danger below it, and a muted status line ("exit 0 · 47ms ·
 * python 3.12.0") at the bottom.
 */
function OutputPane({
  result,
  pending,
}: {
  result: RunResult | null;
  pending: boolean;
}) {
  return (
    <div className="border-outline-subtle bg-surface-lowest flex min-h-[168px] flex-1 flex-col gap-2 overflow-auto rounded-md border px-3 py-2 font-mono text-[12px] leading-relaxed">
      {!result && !pending && (
        <span className="text-fg-muted">Output will appear here. ⌘⏎ to run.</span>
      )}

      {pending && !result && (
        <span className="text-fg-muted motion-safe:animate-pulse">Running…</span>
      )}

      {result?.stdout && (
        <pre className="text-fg break-words whitespace-pre-wrap">{result.stdout}</pre>
      )}

      {result?.stderr && (
        <pre className="text-danger break-words whitespace-pre-wrap">
          {result.stderr}
        </pre>
      )}

      {result && !result.stdout && !result.stderr && (
        <span className="text-fg-muted">(no output)</span>
      )}

      {result && result.exitCode !== -1 && (
        <div className="text-fg-muted mt-auto pt-1 text-[11px]">
          {`exit ${result.exitCode} · ${result.timeMs}ms · ${result.language}${
            result.version ? ` ${result.version}` : ""
          }`}
        </div>
      )}
    </div>
  );
}
