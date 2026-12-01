"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowDown, Check, Copy, Download, Search } from "lucide-react";
import type { TranscriptEntry } from "@/db/schema";
import { mergeTurns } from "@/lib/transcript";
import { cn } from "@/lib/utils";

type Role = TranscriptEntry["role"];

/**
 * Chat-style transcript: interviewer on the left, candidate on the right,
 * consecutive lines from the same speaker merged into one bubble.
 *
 * When `follow` is on (live calls) it sticks to the bottom only while the
 * reader is already at the bottom; scrolling up to re-read pauses it and
 * shows a "Jump to latest" button instead of yanking them back down.
 */
export function TranscriptView({
  turns,
  live,
  startedAt,
  follow = false,
  query = "",
  className,
}: {
  turns: TranscriptEntry[];
  live?: { role: Role; text: string } | null;
  startedAt?: Date | string | null;
  follow?: boolean;
  /** Show only lines containing this text, with matches highlighted. */
  query?: string;
  className?: string;
}) {
  const q = query.trim().toLowerCase();
  const merged = mergeTurns(turns);
  const shown = q ? merged.filter((t) => t.text.toLowerCase().includes(q)) : merged;
  const scroller = useRef<HTMLDivElement>(null);
  const [atBottom, setAtBottom] = useState(true);
  const start = startedAt ? new Date(startedAt).getTime() : null;

  useEffect(() => {
    if (!follow || !atBottom) return;
    const el = scroller.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [follow, atBottom, merged.length, live?.text]);

  function onScroll() {
    const el = scroller.current;
    if (el) setAtBottom(el.scrollHeight - el.scrollTop - el.clientHeight < 48);
  }

  function jump() {
    const el = scroller.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }

  return (
    <div className={cn("relative min-h-0", className)}>
      <div ref={scroller} onScroll={onScroll} className="h-full space-y-3 overflow-y-auto px-4 py-4">
        {merged.length === 0 && !live ? (
          <p className="text-[13px] text-fg-muted">The conversation will appear here.</p>
        ) : null}
        {q && shown.length === 0 ? (
          <p className="text-[13px] text-fg-muted">No lines mention &ldquo;{query.trim()}&rdquo;.</p>
        ) : null}
        {shown.map((t, i) => (
          <Bubble
            key={i}
            role={t.role}
            text={t.text}
            query={q}
            time={start ? clock(new Date(t.at).getTime() - start) : null}
          />
        ))}
        {live ? <Bubble role={live.role} text={live.text} partial /> : null}
      </div>
      {follow && !atBottom ? (
        <button
          type="button"
          onClick={jump}
          className="absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-1 rounded-full border border-outline bg-surface-container-high px-3 py-1 text-[12px] text-fg shadow-md"
        >
          <ArrowDown className="h-3 w-3" /> Jump to latest
        </button>
      ) : null}
    </div>
  );
}

function clock(ms: number) {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function Bubble({
  role,
  text,
  time,
  partial,
  query,
}: {
  role: Role;
  text: string;
  time?: string | null;
  partial?: boolean;
  query?: string;
}) {
  const me = role === "candidate";
  return (
    <div className={cn("flex flex-col gap-1", me ? "items-end" : "items-start")}>
      <span className="px-1 text-[11px] text-fg-muted">
        {me ? "You" : "Alex"}
        {time ? ` · ${time}` : ""}
      </span>
      <p
        className={cn(
          "max-w-[85%] whitespace-pre-wrap rounded-[12px] px-3 py-2 text-[13px] leading-relaxed",
          me
            ? "rounded-tr-[4px] bg-surface-container-highest text-fg"
            : "rounded-tl-[4px] bg-surface-container-high text-fg",
          partial && "opacity-70",
        )}
      >
        {query ? highlight(text, query) : text}
      </p>
    </div>
  );
}

function highlight(text: string, q: string) {
  const out: React.ReactNode[] = [];
  const lower = text.toLowerCase();
  let i = 0;
  for (let at = lower.indexOf(q); at !== -1; at = lower.indexOf(q, i)) {
    out.push(text.slice(i, at), <mark key={at} className="rounded-[3px] bg-warning/30 text-fg">{text.slice(at, at + q.length)}</mark>);
    i = at + q.length;
  }
  out.push(text.slice(i));
  return out;
}

/** Plain-text version for copying / downloading. */
export function transcriptToText(turns: TranscriptEntry[], startedAt?: Date | string | null): string {
  const start = startedAt ? new Date(startedAt).getTime() : null;
  return mergeTurns(turns)
    .map((t) => {
      const time = start ? `[${clock(new Date(t.at).getTime() - start)}] ` : "";
      return `${time}${t.role === "interviewer" ? "Alex" : "You"}: ${t.text}`;
    })
    .join("\n\n");
}

/** Transcript with a search box and copy / download buttons, for reviewing after the call. */
export function TranscriptPanel({
  turns,
  startedAt,
  fileName,
  className,
}: {
  turns: TranscriptEntry[];
  startedAt?: Date | string | null;
  fileName: string;
  className?: string;
}) {
  const [query, setQuery] = useState("");
  const [copied, setCopied] = useState(false);

  async function copy() {
    await navigator.clipboard.writeText(transcriptToText(turns, startedAt));
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  function download() {
    const blob = new Blob([transcriptToText(turns, startedAt)], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${fileName}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const btn =
    "flex h-8 items-center gap-1.5 rounded-[8px] px-2.5 text-[12px] font-medium text-fg-variant hover:bg-surface-container-high hover:text-fg";

  return (
    <div className="flex min-h-0 flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b border-outline-subtle px-4 py-2.5">
        <label className="flex h-8 min-w-0 flex-1 items-center gap-2 rounded-[8px] border border-outline-subtle bg-surface px-2.5">
          <Search className="h-3.5 w-3.5 shrink-0 text-fg-muted" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search the transcript"
            aria-label="Search the transcript"
            className="min-w-0 flex-1 bg-transparent text-[13px] outline-none placeholder:text-fg-muted"
          />
        </label>
        <button type="button" onClick={() => void copy()} className={btn}>
          {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
          {copied ? "Copied" : "Copy"}
        </button>
        <button type="button" onClick={download} className={btn}>
          <Download className="h-3.5 w-3.5" /> Download
        </button>
      </div>
      <TranscriptView turns={turns} startedAt={startedAt} query={query} className={className} />
    </div>
  );
}
