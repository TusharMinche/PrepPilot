"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Headphones, Loader2, Mic, MicOff, PanelRightClose, PanelRightOpen, PhoneOff, RotateCcw } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { api } from "@/trpc/react";
import { useLiveInterview, type CallStatus, type Turn } from "@/components/interview/use-live-interview";
import { TranscriptView } from "@/components/interview/transcript-view";
import { ROUND_META, isCodingRound } from "@/lib/rounds";
import { DsaRoom } from "./dsa-room";

export function InterviewRoom({ id }: { id: string }) {
  const { data, isLoading, error } = api.interview.get.useQuery(
    { id },
    { refetchOnWindowFocus: false, retry: false },
  );

  if (isLoading) {
    return (
      <div className="grid min-h-svh place-items-center">
        <Loader2 className="h-6 w-6 animate-spin text-fg-muted" />
      </div>
    );
  }
  if (error || !data) {
    return <Notice title="Interview not found" body="It may have been deleted, or it belongs to another account." />;
  }
  const c = data.config;
  if (c.type === "company" && !ROUND_META[c.round].live) {
    return (
      <Notice
        title="Not live yet"
        body="This round doesn't have a live room yet. Resume, technical and behavioural rounds work today."
      />
    );
  }

  if (isCodingRound(c)) {
    if (!data.problem) return <Notice title="No problem yet" body="This round doesn't have a problem assigned. Start it again from Practice." />;
    return (
      <DsaRoom
        id={id}
        title={c.type === "company" ? `${c.company} · ${ROUND_META[c.round].short}` : "DSA round"}
        backHref={c.type === "company" ? `/practice/company/${c.prepId}` : "/practice"}
        problem={data.problem}
        savedCode={data.code}
        minutes={data.minutes}
        initialStatus={data.status}
        initialTranscript={data.transcript}
      />
    );
  }

  const info =
    c.type === "company"
      ? {
          title: `${c.company} · ${ROUND_META[c.round].label}`,
          blurb:
            c.round === "behavioral"
              ? `Alex will ask about real situations from your past work, the way ${c.company} does. Answer with specific examples.`
              : `Alex will ask about your projects and the fundamentals ${c.company} asks about.`,
          backHref: `/practice/company/${c.prepId}`,
        }
      : {
          title: "Resume interview",
          blurb: "Alex will ask about your projects and experience.",
          backHref: "/practice",
        };

  return (
    <Room
      id={id}
      {...info}
      role={c.type === "dsa" ? "Software Engineer" : c.role}
      minutes={data.minutes}
      initialStatus={data.status}
      initialTranscript={data.transcript}
    />
  );
}

function Room({
  id,
  title,
  blurb,
  backHref,
  role,
  minutes,
  initialStatus,
  initialTranscript,
}: {
  id: string;
  title: string;
  blurb: string;
  backHref: string;
  role: string;
  minutes: number;
  initialStatus: "scheduled" | "in_progress" | "completed" | "cancelled";
  initialTranscript: Turn[];
}) {
  const call = useLiveInterview({ id, initialTranscript });

  // Build the question plan while the candidate is on the lobby screen.
  const prepare = api.interview.prepare.useMutation();
  const prepareStarted = useRef(false);
  useEffect(() => {
    if (prepareStarted.current || initialStatus !== "scheduled") return;
    prepareStarted.current = true;
    prepare.mutate({ id });
  }, [id, initialStatus, prepare]);

  const alreadyEnded = initialStatus === "completed" || initialStatus === "cancelled";
  const ended = call.status === "ended" || (alreadyEnded && call.status === "idle");
  const inCall = call.status === "live" || call.status === "reconnecting" || call.status === "ending";
  const [showTranscript, setShowTranscript] = useState(true);

  // Once the call is over, the feedback page is where the candidate goes next.
  const router = useRouter();
  useEffect(() => {
    if (ended) router.replace(`/practice/${id}/feedback`);
  }, [ended, id, router]);

  return (
    <div className="flex min-h-svh flex-col">
      <header className="flex h-14 shrink-0 items-center gap-3 border-b border-outline-subtle px-4">
        <Link href={backHref} className={buttonVariants({ variant: "ghost", size: "icon" })} aria-label="Back">
          <ArrowLeft className="h-4 w-4" />
        </Link>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[14px] font-semibold">{title}</p>
          <p className="truncate text-[12px] text-fg-muted">{role}</p>
        </div>
        {inCall && call.remainingSec != null ? <Timer sec={call.remainingSec} /> : null}
        <Button
          variant="ghost"
          size="icon"
          className="hidden lg:inline-flex"
          onClick={() => setShowTranscript((v) => !v)}
          aria-label={showTranscript ? "Hide transcript" : "Show transcript"}
        >
          {showTranscript ? <PanelRightClose className="h-4 w-4" /> : <PanelRightOpen className="h-4 w-4" />}
        </Button>
      </header>

      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        {/* Stage */}
        <section className="flex flex-1 flex-col items-center justify-center gap-8 px-4 py-10">
          {ended ? (
            <EndedCard />
          ) : call.status === "idle" || call.status === "starting" || call.status === "error" ? (
            <Lobby
              blurb={blurb}
              minutes={minutes}
              rejoin={initialStatus === "in_progress"}
              starting={call.status === "starting"}
              error={call.error}
              onStart={call.start}
            />
          ) : (
            <>
              <Orb levels={call.levels} />
              <p className="text-[14px] text-fg-variant" aria-live="polite">
                {statusLine(call.status, call.live?.role)}
              </p>
              <Caption live={call.live} last={call.turns[call.turns.length - 1]} />
              <div className="flex items-center gap-3">
                <Button
                  variant="secondary"
                  size="lg"
                  onClick={call.toggleMute}
                  aria-pressed={call.muted}
                  disabled={call.status === "ending"}
                >
                  {call.muted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                  {call.muted ? "Unmute" : "Mute"}
                </Button>
                <Button
                  variant="danger"
                  size="lg"
                  onClick={() => void call.end("user_ended")}
                  disabled={call.status === "ending"}
                >
                  {call.status === "ending" ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <PhoneOff className="h-4 w-4" />
                  )}
                  End interview
                </Button>
              </div>
            </>
          )}
        </section>

        {/* Transcript */}
        <aside
          className={cn(
            "flex max-h-[45svh] min-h-0 flex-col border-t border-outline-subtle lg:max-h-none lg:w-[400px] lg:border-l lg:border-t-0",
            !showTranscript && "lg:hidden",
          )}
        >
          <h2 className="border-b border-outline-subtle px-4 py-3 text-[13px] font-semibold text-fg-variant">
            Transcript
          </h2>
          <TranscriptView turns={call.turns} live={call.live} follow className="flex-1" />
        </aside>
      </div>
    </div>
  );
}

export function statusLine(status: CallStatus, speaking?: Turn["role"]) {
  if (status === "reconnecting") return "Reconnecting…";
  if (status === "ending") return "Wrapping up…";
  if (speaking === "interviewer") return "Alex is speaking";
  if (speaking === "candidate") return "Listening to you…";
  return "Your turn. Speak whenever you're ready.";
}

export function Lobby({
  blurb,
  minutes,
  rejoin,
  starting,
  error,
  onStart,
}: {
  blurb: string;
  minutes: number;
  rejoin: boolean;
  starting: boolean;
  error: string | null;
  onStart: () => void;
}) {
  return (
    <div className="w-full max-w-md space-y-5 rounded-[14px] border border-outline-subtle bg-surface-container p-6">
      <div>
        <h1 className="text-2xl font-bold">{rejoin ? "Rejoin your interview" : "Ready when you are"}</h1>
        <p className="mt-1 text-[14px] text-fg-variant">
          {blurb} About {minutes} minutes. Answer out loud, like a real call.
        </p>
      </div>
      <ul className="space-y-2 text-[13px] text-fg-variant">
        <li className="flex gap-2">
          <Headphones className="mt-0.5 h-4 w-4 shrink-0 text-fg-muted" />
          Use headphones so the interviewer doesn&apos;t hear itself.
        </li>
        <li className="flex gap-2">
          <Mic className="mt-0.5 h-4 w-4 shrink-0 text-fg-muted" />
          Your browser will ask for microphone access.
        </li>
      </ul>
      {error ? (
        <p role="alert" className="rounded-[8px] bg-danger/10 px-3 py-2 text-[13px] text-danger">
          {error}
        </p>
      ) : null}
      <Button size="lg" className="w-full" onClick={onStart} disabled={starting}>
        {starting ? <Loader2 className="h-4 w-4 animate-spin" /> : rejoin ? <RotateCcw className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
        {starting ? "Preparing your interviewer…" : rejoin ? "Rejoin interview" : "Start interview"}
      </Button>
    </div>
  );
}

function EndedCard() {
  return (
    <div className="flex items-center gap-3 text-fg-variant">
      <Loader2 className="h-5 w-5 animate-spin" />
      Interview complete. Opening your feedback…
    </div>
  );
}

/** The line being spoken right now (or the last one), like call captions. */
export function Caption({ live, last }: { live: { role: Turn["role"]; text: string } | null; last?: Turn }) {
  const line = live ?? (last ? { role: last.role, text: last.text } : null);
  if (!line) return null;
  const words = line.text.split(" ");
  const text = words.length > 40 ? `…${words.slice(-40).join(" ")}` : line.text;
  return (
    <p className="max-w-xl text-center text-[15px] leading-relaxed text-fg">
      <span className={cn("font-semibold", line.role === "interviewer" ? "text-primary" : "text-secondary")}>
        {line.role === "interviewer" ? "Alex: " : "You: "}
      </span>
      {text}
    </p>
  );
}

/** Pulses with whoever is talking. Driven by rAF + refs, not React state. */
export function Orb({ levels, small = false }: { levels: () => { ai: number; mic: number }; small?: boolean }) {
  const core = useRef<HTMLDivElement>(null);
  const ring = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let raf = 0;
    let ai = 0;
    let mic = 0;
    const loop = () => {
      const l = levels();
      ai += (l.ai - ai) * 0.25;
      mic += (l.mic - mic) * 0.25;
      if (core.current) core.current.style.transform = `scale(${1 + ai * 0.35})`;
      if (ring.current) {
        ring.current.style.transform = `scale(${1 + mic * 0.5})`;
        ring.current.style.opacity = String(0.15 + mic * 0.6);
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [levels]);

  return (
    <div className={cn("relative grid shrink-0 place-items-center", small ? "h-10 w-10" : "h-48 w-48")}>
      <div ref={ring} className="absolute inset-0 rounded-full border-2 border-secondary" />
      <div
        ref={core}
        className={cn(
          "rounded-full bg-[radial-gradient(circle_at_35%_30%,var(--primary-hover),var(--primary-pressed))]",
          small ? "h-7 w-7" : "h-32 w-32 shadow-[0_0_60px_-10px_var(--primary)]",
        )}
      />
    </div>
  );
}

export function Timer({ sec }: { sec: number }) {
  const m = Math.floor(sec / 60);
  const s = String(sec % 60).padStart(2, "0");
  return (
    <span
      className={cn(
        "rounded-full px-2.5 py-1 font-mono text-[12px] tabular-nums",
        sec <= 120 ? "bg-warning/15 text-warning" : "bg-surface-container text-fg-variant",
      )}
    >
      {m}:{s}
    </span>
  );
}

export function Notice({ title, body }: { title: string; body: string }) {
  return (
    <div className="grid min-h-svh place-items-center px-4">
      <div className="max-w-md space-y-3 text-center">
        <h1 className="text-2xl font-bold">{title}</h1>
        <p className="text-[14px] text-fg-variant">{body}</p>
        <Link href="/dashboard" className={buttonVariants({ size: "md" })}>
          Back to dashboard
        </Link>
      </div>
    </div>
  );
}
