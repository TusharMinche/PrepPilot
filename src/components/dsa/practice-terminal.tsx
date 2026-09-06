"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import CodeMirror, {
  keymap,
  Prec,
  type Extension,
} from "@uiw/react-codemirror";
import { oneDark } from "@codemirror/theme-one-dark";
import { python } from "@codemirror/lang-python";
import { cpp } from "@codemirror/lang-cpp";
import { java } from "@codemirror/lang-java";
import { javascript } from "@codemirror/lang-javascript";
import { go } from "@codemirror/lang-go";
import { useTheme } from "next-themes";
import { Loader2, Maximize2, Play, Save } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { api } from "@/trpc/react";
import { usePreferredLanguage } from "@/lib/use-preferred-language";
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

type RunResult = {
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

export function PracticeTerminal({
  q,
  lessonId,
  sheetId,
  // Shown in the drawer (opens the fullscreen page); hidden on the fullscreen
  // page itself, where it would just reload the same route.
  showFullscreen = true,
}: {
  q: {
    question_id: string;
    code_snippet: string | null;
    language: string | null;
    stdin: string | null;
  };
  lessonId: string;
  sheetId: string;
  showFullscreen?: boolean;
}) {
  const [code, setCode] = useState(q.code_snippet ?? "");
  const [stdin, setStdin] = useState(q.stdin ?? "");
  // Language: this question's saved language wins, else the user's remembered
  // preference. Shared with the rest of the app via usePreferredLanguage.
  const [language, setLanguage] = usePreferredLanguage(q.language);
  const [result, setResult] = useState<RunResult | null>(null);
  const [saveFlash, setSaveFlash] = useState(false);
  const [isMac, setIsMac] = useState(false);
  const [mounted, setMounted] = useState(false);
  // Resolve platform + theme only after mount so SSR and the first client
  // render agree — both start on the Ctrl fallback and the light editor theme.
  // Avoids hydration mismatches on the kbd hint and CodeMirror's theme class
  // (this component is now SSR'd on the fullscreen practice page).
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setIsMac(isMacPlatform()), []);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setMounted(true), []);

  const { resolvedTheme } = useTheme();
  const utils = api.useUtils();

  // One mutation instance backs both autosave (silent) and the manual Save
  // button (toast + flash, via per-call onSuccess). It only ever writes
  // code/language/stdin — never notes/approach — so the Notes tab's own save
  // stays independent.
  const persist = api.dsa.question.updateNotes.useMutation({
    onError: (e) => toast.error(e.message),
    onSettled: () => utils.dsa.lesson.questions.invalidate({ lessonId, sheetId }),
  });

  const run = api.dsa.question.runCode.useMutation({
    onSuccess: (res) => {
      setResult(res);
      // exitCode -1 marks an infrastructure failure (network/Piston down),
      // which the RPC returns softly. Those get a toast; ordinary user-code
      // errors stay in the output pane only.
      if (res.exitCode === -1) toast.error(res.stderr);
    },
    onError: (e) => toast.error(e.message), // rate limit, validation, etc.
    onSettled: () => utils.dsa.lesson.questions.invalidate({ lessonId, sheetId }),
  });

  // Run implicitly persists code+stdin+language server-side, so we don't also
  // fire an autosave here.
  const doRun = useCallback(() => {
    run.mutate({
      questionId: q.question_id,
      language,
      code,
      stdin: stdin || undefined,
    });
  }, [run, q.question_id, language, code, stdin]);

  const doSave = useCallback(() => {
    persist.mutate(
      {
        questionId: q.question_id,
        codeSnippet: code || null,
        language,
        stdin: stdin || null,
      },
      {
        onSuccess: () => {
          toast.success("Saved");
          setSaveFlash(true);
          window.setTimeout(() => setSaveFlash(false), 200);
        },
      },
    );
  }, [persist, q.question_id, code, language, stdin]);

  // Autosave-on-type, debounced 2s. Skips the initial mount so opening the
  // drawer doesn't write. Run/Save persist eagerly; this catches idle edits.
  const firstRender = useRef(true);
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    const t = window.setTimeout(() => {
      persist.mutate({
        questionId: q.question_id,
        codeSnippet: code || null,
        language,
        stdin: stdin || null,
      });
    }, 2000);
    return () => window.clearTimeout(t);
    // persist is stable across renders; deps are the values we're saving.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, stdin, language]);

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
              doRun();
              return true;
            },
          },
        ]),
      ),
    ],
    [language, doRun],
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
          onChange={(e) => setLanguage(e.target.value)}
          aria-label="Language"
          className="rounded-md border border-outline-subtle bg-surface-low px-2 py-1 text-[12px] text-fg-variant focus:border-outline focus:outline-none"
        >
          {LANGS.map((l) => (
            <option key={l} value={l}>
              {l}
            </option>
          ))}
        </select>

        <div className="ml-auto flex items-center gap-2">
          {showFullscreen && (
            <Link
              href={`/dsa/practice/${q.question_id}`}
              title="Open in fullscreen"
              aria-label="Open in fullscreen"
              className="grid h-8 w-8 place-items-center rounded-md border border-outline-subtle bg-surface-container text-fg-variant [transition:color_var(--dur-hover)_var(--ease-out),background-color_var(--dur-hover)_var(--ease-out),transform_var(--dur-press)_var(--ease-out)] hover:bg-surface-container-high hover:text-fg active:scale-[0.97]"
            >
              <Maximize2 className="h-3.5 w-3.5" strokeWidth={2} />
            </Link>
          )}
          <Button
            size="sm"
            variant="primary"
            onClick={doRun}
            disabled={run.isPending}
            className="gap-1.5"
          >
            {run.isPending ? (
              <>
                <Loader2 className="h-3.5 w-3.5 motion-safe:animate-spin motion-reduce:animate-pulse" />
                Running…
              </>
            ) : (
              <>
                <Play className="h-3.5 w-3.5" strokeWidth={2.5} />
                Run
                <kbd className="ml-0.5 font-mono text-[10px] text-on-primary/70">
                  {kbd}
                </kbd>
              </>
            )}
          </Button>

          <Button
            size="sm"
            variant="secondary"
            onClick={doSave}
            disabled={persist.isPending}
            className={cn(saveFlash && "bg-success/15")}
          >
            <Save className="h-3.5 w-3.5" strokeWidth={2} />
            Save
          </Button>
        </div>
      </div>

      {/* Editor (left) + IO (right) */}
      <div className="grid gap-3 lg:grid-cols-5">
        {/* Code editor — 60% */}
        <div className="overflow-hidden rounded-md border border-outline-subtle lg:col-span-3">
          <CodeMirror
            value={code}
            onChange={setCode}
            extensions={extensions}
            theme={editorTheme}
            height="340px"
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
        <div className="flex flex-col gap-3 lg:col-span-2">
          <label className="block">
            <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.06em] text-fg-muted">
              Stdin
            </div>
            <textarea
              value={stdin}
              onChange={(e) => setStdin(e.target.value)}
              rows={6}
              spellCheck={false}
              placeholder="Input passed to your program…"
              className="w-full resize-none rounded-md border border-outline-subtle bg-surface-lowest px-3 py-2 font-mono text-[12px] text-fg placeholder:text-fg-muted focus:border-outline focus:outline-none"
            />
          </label>

          <div className="flex min-h-0 flex-1 flex-col">
            <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.06em] text-fg-muted">
              Output
            </div>
            <OutputPane result={result} pending={run.isPending} />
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
    <div className="flex min-h-[168px] flex-1 flex-col gap-2 overflow-auto rounded-md border border-outline-subtle bg-surface-lowest px-3 py-2 font-mono text-[12px] leading-relaxed">
      {!result && !pending && (
        <span className="text-fg-muted">
          Output will appear here. ⌘⏎ to run.
        </span>
      )}

      {pending && !result && (
        <span className="text-fg-muted motion-safe:animate-pulse">Running…</span>
      )}

      {result?.stdout && (
        <pre className="whitespace-pre-wrap break-words text-fg">
          {result.stdout}
        </pre>
      )}

      {result?.stderr && (
        <pre className="whitespace-pre-wrap break-words text-danger">
          {result.stderr}
        </pre>
      )}

      {result && !result.stdout && !result.stderr && (
        <span className="text-fg-muted">(no output)</span>
      )}

      {result && result.exitCode !== -1 && (
        <div className="mt-auto pt-1 text-[11px] text-fg-muted">
          {`exit ${result.exitCode} · ${result.timeMs}ms · ${result.language}${
            result.version ? ` ${result.version}` : ""
          }`}
        </div>
      )}
    </div>
  );
}
