"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Save } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { api } from "@/trpc/react";
import { usePreferredLanguage } from "@/lib/use-preferred-language";
import { Button } from "@/components/ui/button";
import { CodeRunner, type RunResult } from "./code-runner";

/**
 * The practice route's code surface (`/dsa/practice/[questionId]`): the
 * shared CodeRunner wired to the user's saved progress — autosave, Save
 * button, and runCode (which also persists). The mock room uses CodeRunner
 * directly with no persistence.
 */
export function PracticeTerminal({
  q,
  lessonId,
  sheetId,
}: {
  q: {
    question_id: string;
    code_snippet: string | null;
    language: string | null;
    stdin: string | null;
  };
  lessonId: string;
  sheetId: string;
}) {
  const [code, setCode] = useState(q.code_snippet ?? "");
  const [stdin, setStdin] = useState(q.stdin ?? "");
  // Language: this question's saved language wins, else the user's remembered
  // preference. Shared with the rest of the app via usePreferredLanguage.
  const [language, setLanguage] = usePreferredLanguage(q.language);
  const [result, setResult] = useState<RunResult | null>(null);
  const [saveFlash, setSaveFlash] = useState(false);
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

  return (
    <CodeRunner
      code={code}
      onCodeChange={setCode}
      stdin={stdin}
      onStdinChange={setStdin}
      language={language}
      onLanguageChange={setLanguage}
      onRun={doRun}
      running={run.isPending}
      result={result}
      actions={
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
      }
    />
  );
}
