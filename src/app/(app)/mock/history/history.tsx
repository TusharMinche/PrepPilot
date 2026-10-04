"use client";

import Link from "next/link";
import { ArrowLeft, Mic } from "lucide-react";
import { api } from "@/trpc/react";
import { buttonVariants } from "@/components/ui/button";
import { HistoryGrid } from "@/components/mock/history-grid";

/** /mock/history — every completed (or resumable) mock, newest first. */
export function MockHistory() {
  const { data, isLoading } = api.mock.history.useQuery();

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <header className="flex items-end justify-between gap-4">
        <div>
          <Link
            href="/mock"
            className="text-fg-muted hover:text-fg mb-2 inline-flex items-center gap-1 text-[13px] [transition:color_var(--dur-hover)_var(--ease-out)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" strokeWidth={2} />
            Lobby
          </Link>
          <h1 className="text-3xl font-bold">Mock history</h1>
          <p className="text-fg-variant mt-1 text-[14px]">
            {isLoading
              ? "Loading your mocks…"
              : `${data?.length ?? 0} mock${data?.length === 1 ? "" : "s"} so far.`}
          </p>
        </div>
        <Link href="/mock" className={buttonVariants({ variant: "primary" })}>
          <Mic className="h-4 w-4" strokeWidth={2} />
          New mock
        </Link>
      </header>

      {isLoading ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              className="border-outline-subtle bg-surface-container-low h-[116px] animate-pulse rounded-[14px] border"
            />
          ))}
        </div>
      ) : !data || data.length === 0 ? (
        <div className="border-outline-subtle bg-surface-container rounded-[14px] border p-10 text-center">
          <p className="text-fg text-[15px] font-medium">No mocks yet</p>
          <p className="text-fg-muted mt-1 text-[13px]">
            Your first one takes about 30 minutes. Feedback lands here when you finish.
          </p>
        </div>
      ) : (
        <HistoryGrid rows={data} />
      )}
    </div>
  );
}
