"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ExternalLink, Save } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { api } from "@/trpc/react";
import { usePreferredLanguage } from "@/lib/use-preferred-language";
import { Button } from "@/components/ui/button";
import { CodeRunner } from "./code-runner";

/**
 * Practice-route code surface. Since the Piston executor was removed, this
 * is now a two-part surface:
 *   1. A prominent "Solve on LeetCode" CTA (when the question has a LC URL).
 *      The Inngest leetcode-sync cron picks the AC up and auto-marks solved.
 *   2. The CodeMirror scratchpad for pseudocode / notes, autosaved to
 *      user_question_progress.code_snippet.
 *
 * For questions WITHOUT a LC URL (Striver basics, pattern printing) the CTA
 * is suppressed and only the scratchpad renders — the user solves locally
 * and manually ticks Solved.
 */
export function PracticeTerminal({
  q,
  lessonId,
  sheetId,
  leetcodeUrl,
}: {
  q: {
    question_id: string;
    code_snippet: string | null;
    language: string | null;
    stdin: string | null;
  };
  lessonId: string;
  sheetId: string;
  /** The question's LeetCode URL, if any. Falsy → suppress the CTA. */
  leetcodeUrl?: string | null;
}) {
  const [code, setCode] = useState(q.code_snippet ?? "");
  // stdin was persisted alongside code when Piston was in play; we keep the
  // column (data stays), but the UI drops it from view.
  const [language, setLanguage] = usePreferredLanguage(q.language);
  const [saveFlash, setSaveFlash] = useState(false);
  const utils = api.useUtils();

  const persist = api.dsa.question.updateNotes.useMutation({
    onError: (e) => toast.error(e.message),
    onSettled: () => utils.dsa.lesson.questions.invalidate({ lessonId, sheetId }),
  });

  const doSave = useCallback(() => {
    persist.mutate(
      {
        questionId: q.question_id,
        codeSnippet: code || null,
        language,
      },
      {
        onSuccess: () => {
          toast.success("Saved");
          setSaveFlash(true);
          window.setTimeout(() => setSaveFlash(false), 200);
        },
      },
    );
  }, [persist, q.question_id, code, language]);

  // Autosave on idle (2s), skipping the initial render.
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
      });
    }, 2000);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, language]);

  return (
    <div className="space-y-4">
      {leetcodeUrl ? (
        <a
          href={leetcodeUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="group flex items-start gap-3 rounded-md border border-primary/40 bg-primary-container/40 p-3 [transition:border-color_var(--dur-hover)_var(--ease-out),background-color_var(--dur-hover)_var(--ease-out)] hover:border-primary hover:bg-primary-container/70"
        >
          <div className="grid h-9 w-9 shrink-0 place-items-center rounded-md bg-primary/15 text-primary">
            <ExternalLink className="h-4 w-4" strokeWidth={2} />
          </div>
          <div className="flex-1">
            <div className="text-[14px] font-semibold text-fg">
              Solve on LeetCode
            </div>
            <p className="mt-0.5 text-[12px] leading-relaxed text-fg-variant">
              Code + submit on LC. Accepted submissions sync back automatically
              within 15 minutes and mark this question Solved.
            </p>
          </div>
        </a>
      ) : (
        <div className="rounded-md border border-dashed border-outline-subtle bg-surface-container-low/50 p-3">
          <div className="text-[13px] font-medium text-fg-variant">
            Not on LeetCode
          </div>
          <p className="mt-1 text-[12px] text-fg-muted">
            Solve this one locally, then tick <strong>Solved</strong> in the
            question row. Use the scratchpad below for pseudocode / notes.
          </p>
        </div>
      )}

      <div>
        <div className="mb-1.5 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.06em] text-fg-muted">
          Scratchpad
          <span className="font-normal normal-case tracking-normal text-fg-muted">
            — pseudocode / notes
          </span>
        </div>
        <CodeRunner
          code={code}
          onCodeChange={setCode}
          language={language}
          onLanguageChange={setLanguage}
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
      </div>
    </div>
  );
}
