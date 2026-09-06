"use client";

import { api } from "@/trpc/react";
import { SheetCard } from "@/components/dsa/sheet-card";
import { StaggerReveal } from "@/components/marketing/reveal";

/**
 * DSA landing — grid of every curated sheet. User picks one to enroll in
 * or open. All three (Striver A2Z, NeetCode 150, Blind 75) are peers.
 */
export default function DsaPage() {
  const { data, isLoading } = api.dsa.sheet.listAll.useQuery();

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <header>
        <h1 className="text-3xl font-bold">DSA Tracker</h1>
        <p className="mt-1 text-[14px] text-fg-variant">
          Pick a sheet to enroll in. You can be enrolled in multiple at once.
        </p>
      </header>

      {isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              className="h-[220px] animate-pulse rounded-[14px] border border-outline-subtle bg-surface-container"
            />
          ))}
        </div>
      ) : (
        <StaggerReveal
          className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
          childDelay={0.06}
          startDelay={0.05}
        >
          {(data ?? []).map((sheet) => (
            <SheetCard key={sheet.id} sheet={sheet} />
          ))}
        </StaggerReveal>
      )}
    </div>
  );
}
