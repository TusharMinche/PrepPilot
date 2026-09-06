"use client";

import Link from "next/link";
import { motion } from "motion/react";
import { ArrowRight, BookOpen, CheckCircle2, PlusCircle } from "lucide-react";
import NumberFlow from "@number-flow/react";
import { toast } from "sonner";
import { Button, buttonVariants } from "@/components/ui/button";
import { api } from "@/trpc/react";

type Sheet = {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  total_questions: number;
  enrolled: boolean;
  solved_count: number;
};

export function SheetCard({ sheet }: { sheet: Sheet }) {
  const utils = api.useUtils();
  const enroll = api.dsa.sheet.enroll.useMutation({
    onSuccess: () => {
      utils.dsa.sheet.listAll.invalidate();
      toast.success(`Enrolled in ${sheet.name}`);
    },
    onError: (e) => toast.error(e.message),
  });

  const progressPct = sheet.total_questions
    ? Math.round((sheet.solved_count / sheet.total_questions) * 100)
    : 0;

  return (
    <div className="group relative flex flex-col rounded-[14px] border border-outline-subtle bg-surface-container p-5 [transition:transform_var(--dur-hover)_var(--ease-out),border-color_var(--dur-hover)_var(--ease-out),background-color_var(--dur-hover)_var(--ease-out)] hover:-translate-y-[1px] hover:border-outline hover:bg-surface-container-high">
      <div className="flex items-start justify-between">
        <div className="grid h-9 w-9 place-items-center rounded-md bg-primary/15 text-primary shadow-[0_0_0_1px_rgba(124,92,255,0.15)]">
          <BookOpen className="h-4 w-4" strokeWidth={1.75} />
        </div>
        {sheet.enrolled ? (
          <span className="inline-flex items-center gap-1 rounded-full border border-outline-subtle bg-surface-container-low px-2 py-0.5 text-[10px] font-medium uppercase tracking-[0.06em] text-fg-variant">
            <CheckCircle2 className="h-3 w-3" strokeWidth={2} /> Enrolled
          </span>
        ) : null}
      </div>

      <h3 className="mt-4 text-[16px] font-semibold text-fg">{sheet.name}</h3>
      <p className="mt-1 line-clamp-2 text-[13px] leading-relaxed text-fg-variant">
        {sheet.description ?? "Curated interview sheet."}
      </p>

      <div className="mt-4 flex items-baseline gap-2">
        <span className="text-2xl font-bold tabular-nums text-fg">
          <NumberFlow value={sheet.solved_count} />
        </span>
        <span className="text-[13px] text-fg-muted">
          / {sheet.total_questions} solved
        </span>
      </div>

      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-container-low">
        <motion.div
          className="h-full rounded-full bg-primary"
          initial={{ width: 0 }}
          animate={{ width: `${progressPct}%` }}
          transition={{ duration: 0.6, ease: [0.23, 1, 0.32, 1] }}
        />
      </div>
      <div className="mt-1 text-right text-[11px] text-fg-muted tabular-nums">
        {progressPct}%
      </div>

      <div className="mt-5 flex gap-2">
        {sheet.enrolled ? (
          <Link
            href={`/dsa/${sheet.slug}`}
            className={buttonVariants({ variant: "primary", size: "md" }) + " flex-1"}
          >
            Open sheet <ArrowRight className="h-3.5 w-3.5" strokeWidth={2} />
          </Link>
        ) : (
          <Button
            className="flex-1"
            disabled={enroll.isPending}
            onClick={() => enroll.mutate({ id: sheet.id })}
          >
            <PlusCircle className="h-3.5 w-3.5" strokeWidth={2} />
            {enroll.isPending ? "Enrolling…" : "Enroll"}
          </Button>
        )}
      </div>
    </div>
  );
}
