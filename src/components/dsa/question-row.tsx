"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Tabs } from "@base-ui-components/react/tabs";
import { ChevronDown, FileText, TerminalSquare } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { api } from "@/trpc/react";
import { DifficultyPill } from "@/components/ui/difficulty-pill";
import { ToggleCheck } from "@/components/ui/toggle-check";
import { Button } from "@/components/ui/button";
import { PracticeTerminal } from "@/components/dsa/practice-terminal";

export type QuestionRowData = {
  question_id: string;
  title: string;
  slug: string;
  difficulty: "easy" | "medium" | "hard";
  tags: string[] | null;
  leetcode_url: string | null;
  gfg_url: string | null;
  takeuforward_url: string | null;
  coding_ninjas_url: string | null;
  article_url: string | null;
  video_url: string | null;
  practice_url: string | null;
  order: number;
  solved: boolean;
  solved_at: Date | null;
  revise: boolean;
  revise_flagged_at: Date | null;
  notes: string | null;
  code_snippet: string | null;
  language: string | null;
  stdin: string | null;
  approach: string | null;
  time_complexity: string | null;
  space_complexity: string | null;
};

export function QuestionRow({
  q,
  lessonId,
  sheetId,
}: {
  q: QuestionRowData;
  lessonId: string;
  sheetId: string;
}) {
  const [open, setOpen] = useState(false);
  const utils = api.useUtils();

  // Optimistically update the lesson.questions query so checkbox flips feel
  // instant. Rollback on error.
  const setSolved = api.dsa.question.setSolved.useMutation({
    onMutate: async ({ solved }) => {
      await utils.dsa.lesson.questions.cancel({ lessonId, sheetId });
      const prev = utils.dsa.lesson.questions.getData({ lessonId, sheetId });
      utils.dsa.lesson.questions.setData({ lessonId, sheetId }, (old) =>
        old?.map((r) =>
          r.question_id === q.question_id
            ? {
                ...r,
                solved,
                solved_at: solved ? new Date() : r.solved_at,
              }
            : r,
        ),
      );
      return { prev };
    },
    onError: (e, _v, ctx) => {
      utils.dsa.lesson.questions.setData({ lessonId, sheetId }, ctx?.prev);
      toast.error(e.message);
    },
    onSettled: () => {
      utils.dsa.lesson.questions.invalidate({ lessonId, sheetId });
      utils.dsa.sheet.listAll.invalidate();
      utils.dsa.sheet.getBySlug.invalidate();
    },
  });

  const setRevise = api.dsa.question.setRevise.useMutation({
    onMutate: async ({ revise }) => {
      await utils.dsa.lesson.questions.cancel({ lessonId, sheetId });
      const prev = utils.dsa.lesson.questions.getData({ lessonId, sheetId });
      utils.dsa.lesson.questions.setData({ lessonId, sheetId }, (old) =>
        old?.map((r) =>
          r.question_id === q.question_id
            ? {
                ...r,
                revise,
                revise_flagged_at: revise ? new Date() : r.revise_flagged_at,
              }
            : r,
        ),
      );
      return { prev };
    },
    onError: (e, _v, ctx) => {
      utils.dsa.lesson.questions.setData({ lessonId, sheetId }, ctx?.prev);
      toast.error(e.message);
    },
    onSettled: () => {
      utils.dsa.lesson.questions.invalidate({ lessonId, sheetId });
    },
  });

  // takeUforward links intentionally omitted — the practice pages there are
  // paid, so we don't send users to a paywall. LeetCode / GfG / Coding Ninjas
  // remain (all free).
  const platforms = [
    { url: q.leetcode_url, label: "LC", title: "LeetCode" },
    { url: q.gfg_url, label: "GfG", title: "GeeksforGeeks" },
    { url: q.coding_ninjas_url, label: "CN", title: "Coding Ninjas" },
  ].filter((p) => p.url);

  return (
    <div
      className={cn(
        "rounded-md border border-outline-subtle bg-surface-container-low [transition:border-color_var(--dur-hover)_var(--ease-out),background-color_var(--dur-hover)_var(--ease-out)]",
        q.revise && !q.solved
          ? "border-l-2 border-l-warning/70"
          : q.solved
            ? "border-l-2 border-l-difficulty-easy/50"
            : "",
      )}
    >
      {/* Row */}
      <div className="flex items-center gap-3 px-3 py-2.5">
        <ToggleCheck
          intent="solved"
          checked={q.solved}
          label={`Mark ${q.title} as solved`}
          onChange={(next) =>
            setSolved.mutate({ questionId: q.question_id, solved: next })
          }
        />

        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="flex flex-1 items-center gap-3 text-left [transition:color_var(--dur-hover)_var(--ease-out)]"
        >
          <span
            className={cn(
              "flex-1 truncate text-[13.5px] font-medium",
              q.solved ? "text-fg-muted line-through" : "text-fg",
            )}
          >
            {q.title}
          </span>
          <DifficultyPill difficulty={q.difficulty} />
          <ChevronDown
            className={cn(
              "h-4 w-4 text-fg-muted [transition:transform_var(--dur-hover)_var(--ease-out)]",
              open && "rotate-180",
            )}
            strokeWidth={2}
          />
        </button>

        <div className="flex items-center gap-1">
          {platforms.map((p) => (
            <a
              key={p.label}
              href={p.url!}
              target="_blank"
              rel="noopener noreferrer"
              title={p.title}
              onClick={(e) => e.stopPropagation()}
              className="grid h-6 w-8 place-items-center rounded border border-outline-subtle bg-surface-container font-mono text-[10px] font-semibold text-fg-variant [transition:color_var(--dur-hover)_var(--ease-out),background-color_var(--dur-hover)_var(--ease-out)] hover:bg-surface-container-high hover:text-fg"
            >
              {p.label}
            </a>
          ))}
        </div>

        <ToggleCheck
          intent="revise"
          checked={q.revise}
          label={`Toggle revise flag on ${q.title}`}
          onChange={(next) =>
            setRevise.mutate({ questionId: q.question_id, revise: next })
          }
        />
      </div>

      {/* Drawer */}
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            key="drawer"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.24, ease: [0.23, 1, 0.32, 1] }}
            className="overflow-hidden"
          >
            <QuestionDrawer q={q} lessonId={lessonId} sheetId={sheetId} />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function QuestionDrawer({
  q,
  lessonId,
  sheetId,
}: {
  q: QuestionRowData;
  lessonId: string;
  sheetId: string;
}) {
  return (
    <div className="border-t border-outline-subtle bg-surface p-4">
      <Tabs.Root defaultValue="notes">
        <Tabs.List className="relative mb-4 flex items-center gap-1 border-b border-outline-subtle">
          <DrawerTab value="notes" icon={<FileText className="h-3.5 w-3.5" />}>
            Notes &amp; Approach
          </DrawerTab>
          <DrawerTab
            value="terminal"
            icon={<TerminalSquare className="h-3.5 w-3.5" />}
          >
            Practice Terminal
          </DrawerTab>
        </Tabs.List>

        <Tabs.Panel value="notes">
          <NotesPanel q={q} lessonId={lessonId} sheetId={sheetId} />
        </Tabs.Panel>

        {/* keepMounted preserves the editor + output across tab switches. */}
        <Tabs.Panel value="terminal" keepMounted>
          <PracticeTerminal q={q} lessonId={lessonId} sheetId={sheetId} />
        </Tabs.Panel>
      </Tabs.Root>
    </div>
  );
}

function DrawerTab({
  value,
  icon,
  children,
}: {
  value: string;
  icon: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <Tabs.Tab
      value={value}
      className={cn(
        "-mb-px flex items-center gap-1.5 border-b-2 border-transparent px-3 py-2 text-[13px] font-medium text-fg-muted",
        "[transition:color_var(--dur-hover)_var(--ease-out),border-color_var(--dur-hover)_var(--ease-out)]",
        "hover:text-fg-variant",
        "data-[selected]:border-primary data-[selected]:text-fg",
      )}
    >
      {icon}
      {children}
    </Tabs.Tab>
  );
}

/** Everything the drawer used to hold: approach, notes, complexities. */
function NotesPanel({
  q,
  lessonId,
  sheetId,
}: {
  q: QuestionRowData;
  lessonId: string;
  sheetId: string;
}) {
  const [notes, setNotes] = useState(q.notes ?? "");
  const [approach, setApproach] = useState(q.approach ?? "");
  const [timeComplexity, setTimeComplexity] = useState(q.time_complexity ?? "");
  const [spaceComplexity, setSpaceComplexity] = useState(
    q.space_complexity ?? "",
  );

  const utils = api.useUtils();
  // Saves only prose fields — code/language/stdin belong to the terminal tab
  // and are left untouched here (updateNotes only overwrites what it's passed).
  const save = api.dsa.question.updateNotes.useMutation({
    onSuccess: () => {
      toast.success("Saved");
      utils.dsa.lesson.questions.invalidate({ lessonId, sheetId });
    },
    onError: (e) => toast.error(e.message),
  });

  return (
    <div className="grid gap-3">
      <Field label="Approach" icon={<FileText className="h-3 w-3" />}>
        <textarea
          value={approach}
          onChange={(e) => setApproach(e.target.value)}
          rows={3}
          placeholder="Describe your approach…"
          className="w-full resize-y rounded-md border border-outline-subtle bg-surface-low px-3 py-2 text-[13px] text-fg placeholder:text-fg-muted focus:border-outline focus:outline-none"
        />
      </Field>

      <Field label="Notes">
        <textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          rows={4}
          placeholder="Notes, tricks, edge cases…"
          className="w-full resize-y rounded-md border border-outline-subtle bg-surface-low px-3 py-2 text-[13px] text-fg placeholder:text-fg-muted focus:border-outline focus:outline-none"
        />
      </Field>

      <div className="grid grid-cols-2 gap-3">
        <Field label="Time complexity">
          <input
            value={timeComplexity}
            onChange={(e) => setTimeComplexity(e.target.value)}
            placeholder="O(n)"
            className="w-full rounded-md border border-outline-subtle bg-surface-low px-3 py-2 font-mono text-[12px] text-fg placeholder:text-fg-muted focus:border-outline focus:outline-none"
          />
        </Field>
        <Field label="Space complexity">
          <input
            value={spaceComplexity}
            onChange={(e) => setSpaceComplexity(e.target.value)}
            placeholder="O(1)"
            className="w-full rounded-md border border-outline-subtle bg-surface-low px-3 py-2 font-mono text-[12px] text-fg placeholder:text-fg-muted focus:border-outline focus:outline-none"
          />
        </Field>
      </div>

      <div className="flex items-center justify-end">
        <Button
          size="sm"
          disabled={save.isPending}
          onClick={() =>
            save.mutate({
              questionId: q.question_id,
              notes: notes || null,
              approach: approach || null,
              timeComplexity: timeComplexity || null,
              spaceComplexity: spaceComplexity || null,
            })
          }
        >
          {save.isPending ? "Saving…" : "Save"}
        </Button>
      </div>
    </div>
  );
}

function Field({
  label,
  icon,
  right,
  children,
}: {
  label: string;
  icon?: React.ReactNode;
  right?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <div className="mb-1.5 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.06em] text-fg-muted">
        {icon}
        <span>{label}</span>
        {right ? <span className="ml-auto">{right}</span> : null}
      </div>
      {children}
    </label>
  );
}
