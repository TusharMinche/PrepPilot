"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { formatDistanceToNowStrict } from "date-fns";
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  Check,
  Loader2,
  Mic,
  Play,
  Search,
  Sparkles,
  Type,
} from "lucide-react";
import { toast } from "sonner";
import { api } from "@/trpc/react";
import { cn } from "@/lib/utils";
import { Button, buttonVariants } from "@/components/ui/button";
import { DifficultyPill } from "@/components/ui/difficulty-pill";
import { CompanyLogo } from "@/components/mock/company-logo";
import { HistoryGrid } from "@/components/mock/history-grid";
import { mockTitle } from "@/lib/mock-format";
import { useCallModePref } from "@/lib/use-voice-pref";
import {
  STT_BLOCK_MESSAGE,
  useSpeechSupport,
} from "@/components/mock/voice-controller";

type Mode = "company" | "progress";
type Role = "sde1" | "sde2" | "senior";
type Duration = 15 | 30 | 45;

const ROLES: Array<{ value: Role; label: string }> = [
  { value: "sde1", label: "SDE-1" },
  { value: "sde2", label: "SDE-2" },
  { value: "senior", label: "Senior" },
];
const DURATIONS: Duration[] = [15, 30, 45];

/**
 * /mock lobby. Two mode cards (Company-specific / Progress-based), shared
 * settings row (format, duration), Start CTA, and recent mocks below.
 * Starting takes a few seconds — the AI writes the opener (and the problem
 * statement when none is stored) before the room opens.
 */
export function MockLobby() {
  const router = useRouter();
  const { data, isLoading } = api.mock.lobbyData.useQuery();

  const [mode, setMode] = useState<Mode>("company");
  const [companyId, setCompanyId] = useState<string | null>(null);
  const [role, setRole] = useState<Role>("sde2");
  const [duration, setDuration] = useState<Duration>(30);
  const [query, setQuery] = useState("");

  const companies = useMemo(() => data?.companies ?? [], [data]);
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? companies.filter((c) => c.name.toLowerCase().includes(q)) : companies;
  }, [companies, query]);
  const company = companies.find((c) => c.id === companyId) ?? null;

  const preview = api.mock.companyPreview.useQuery(
    { companyId: companyId ?? "", role },
    { enabled: !!companyId && (company?.pool_count ?? 0) > 0 },
  );

  const start = api.mock.start.useMutation({
    onSuccess: ({ sessionId }) => router.push(`/mock/${sessionId}`),
    onError: (e) => toast.error(e.message),
  });

  const aiConfigured = data?.aiConfigured ?? true;
  const atCap = !!data && data.usage.used >= data.usage.max;
  const progressReady = data?.progress.hasProgressData ?? false;
  const canStart =
    !!data &&
    aiConfigured &&
    !atCap &&
    !start.isPending &&
    (mode === "company" ? !!companyId : progressReady);

  function doStart() {
    if (!canStart) return;
    if (mode === "company" && companyId) {
      start.mutate({ mode: "company", companyId, role, durationMin: duration });
    } else {
      start.mutate({ mode: "progress", role, durationMin: duration });
    }
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <header className="flex items-end justify-between gap-4">
        <div>
          <h1 className="text-4xl font-bold">Mock Interview</h1>
          <p className="text-fg-variant mt-1 text-[14px]">
            One problem, a live AI interviewer, and a scored rubric at the end.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {data && (
            <span
              className={cn(
                "rounded-full border px-3 py-1 text-[11px] font-medium tracking-[0.06em] uppercase tabular-nums",
                atCap
                  ? "border-danger/40 bg-danger/10 text-danger"
                  : "border-outline-subtle bg-surface-container-low text-fg-variant",
              )}
            >
              {data.usage.used} / {data.usage.max} today
            </span>
          )}
          <Link
            href="/mock/history"
            className={buttonVariants({ variant: "secondary" })}
          >
            History
          </Link>
        </div>
      </header>

      {/* ── Blockers / resume ─────────────────────────────── */}
      {data && !aiConfigured && (
        <div className="border-warning/40 bg-warning/10 flex gap-3 rounded-[14px] border p-4">
          <AlertTriangle
            className="text-warning mt-0.5 h-5 w-5 shrink-0"
            strokeWidth={2}
          />
          <div className="text-fg-variant space-y-1.5 text-[13px] leading-relaxed">
            <p className="text-fg font-medium">Mock interviews need an AI API key.</p>
            <p>
              Create a free Gemini key at{" "}
              <a
                href="https://aistudio.google.com/apikey"
                target="_blank"
                rel="noopener noreferrer"
                className="text-primary underline underline-offset-2"
              >
                aistudio.google.com/apikey
              </a>
              , add it to <code className="font-mono text-[12px]">.env.local</code> as{" "}
              <code className="font-mono text-[12px]">AI_API_KEY=…</code>, then restart{" "}
              <code className="font-mono text-[12px]">pnpm dev</code>.
            </p>
          </div>
        </div>
      )}

      {data?.inProgress && (
        <Link
          href={`/mock/${data.inProgress.id}`}
          className="group border-primary/30 bg-primary-container/40 hover:bg-primary-container/60 flex items-center gap-3 rounded-[14px] border p-4 [transition:background-color_var(--dur-hover)_var(--ease-out)]"
        >
          <span className="relative flex h-2.5 w-2.5">
            <span className="bg-primary absolute inline-flex h-full w-full rounded-full opacity-60 motion-safe:animate-ping" />
            <span className="bg-primary relative inline-flex h-2.5 w-2.5 rounded-full" />
          </span>
          <div className="flex-1 text-[14px]">
            <span className="text-fg font-medium">Mock in progress</span>
            <span className="text-fg-variant">
              {" "}
              ·{" "}
              {mockTitle({
                mode: data.inProgress.mode,
                companyName: data.inProgress.company_name,
                role: data.inProgress.role,
                topic: data.inProgress.topic,
              })}{" "}
              · {data.inProgress.question_title}
            </span>
          </div>
          <span className="text-on-primary-container flex items-center gap-1 text-[13px] font-medium">
            Resume
            <ArrowRight className="h-4 w-4 [transition:transform_var(--dur-hover)_var(--ease-out)] group-hover:translate-x-0.5" />
          </span>
        </Link>
      )}

      {/* ── Mode cards ────────────────────────────────────── */}
      <div className="grid gap-4 lg:grid-cols-2">
        <ModeCard
          active={mode === "company"}
          onSelect={() => setMode("company")}
          icon={<Building2 className="h-4 w-4" strokeWidth={1.75} />}
          title="Company-specific"
          subtitle="Styled after a target company's DSA round."
        >
          <div className="space-y-4">
            <div>
              <FieldLabel>Company</FieldLabel>
              <label className="border-outline-subtle bg-surface-container-low text-fg-muted focus-within:border-outline mb-2 flex items-center gap-2 rounded-md border px-2.5 py-1.5">
                <Search className="h-3.5 w-3.5" strokeWidth={2} />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onFocus={() => setMode("company")}
                  placeholder="Search companies…"
                  className="text-fg placeholder:text-fg-muted flex-1 bg-transparent text-[13px] focus:outline-none"
                />
              </label>
              <div className="grid max-h-[148px] grid-cols-2 gap-1.5 overflow-y-auto pr-1 sm:grid-cols-3">
                {isLoading &&
                  [0, 1, 2, 3, 4, 5].map((i) => (
                    <div
                      key={i}
                      className="bg-surface-container-low h-9 animate-pulse rounded-md"
                    />
                  ))}
                {filtered.map((c) => {
                  const selected = c.id === companyId;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        setMode("company");
                        setCompanyId(c.id);
                      }}
                      aria-pressed={selected}
                      className={cn(
                        "flex items-center gap-2 rounded-md border px-2 py-1.5 text-left text-[13px]",
                        "[transition:border-color_var(--dur-hover)_var(--ease-out),background-color_var(--dur-hover)_var(--ease-out),transform_var(--dur-press)_var(--ease-out)] active:scale-[0.97]",
                        selected
                          ? "border-primary/50 bg-primary-container/50 text-fg"
                          : "border-outline-subtle bg-surface-container-low text-fg-variant hover:border-outline hover:text-fg",
                      )}
                    >
                      <CompanyLogo
                        name={c.name}
                        logoUrl={c.logo_url}
                        className="h-5 w-5"
                      />
                      <span className="truncate">{c.name}</span>
                    </button>
                  );
                })}
                {!isLoading && filtered.length === 0 && (
                  <p className="text-fg-muted col-span-full py-3 text-center text-[12px]">
                    No company matches “{query}”.
                  </p>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-end gap-6">
              <div>
                <FieldLabel>Role</FieldLabel>
                <Segmented
                  value={role}
                  options={ROLES}
                  onChange={(r) => {
                    setRole(r);
                    setMode("company");
                  }}
                />
              </div>
              <div>
                <FieldLabel>Round</FieldLabel>
                <div className="flex gap-1.5">
                  <Chip active>DSA</Chip>
                  <Chip disabled title="Coming soon">
                    System Design · soon
                  </Chip>
                </div>
              </div>
            </div>

            {company && (
              <div className="border-outline-subtle bg-surface-container-low rounded-md border p-3 text-[12px]">
                {company.pool_count > 0 ? (
                  <>
                    <div className="text-fg-variant mb-2 font-medium">
                      Top recent {company.name} questions
                    </div>
                    <ul className="space-y-1">
                      {(preview.data ?? []).map((q) => (
                        <li key={q.id} className="text-fg flex items-center gap-2">
                          <span className="flex-1 truncate">{q.title}</span>
                          <DifficultyPill difficulty={q.difficulty} />
                        </li>
                      ))}
                    </ul>
                  </>
                ) : (
                  <p className="text-fg-muted">
                    <Sparkles
                      className="text-primary mr-1 inline h-3.5 w-3.5"
                      strokeWidth={2}
                    />
                    AI picks from your sheets in {company.name}&apos;s style — a curated{" "}
                    {company.name} question pool is coming soon.
                  </p>
                )}
              </div>
            )}
          </div>
        </ModeCard>

        <ModeCard
          active={mode === "progress"}
          onSelect={() => setMode("progress")}
          icon={<Sparkles className="h-4 w-4" strokeWidth={1.75} />}
          title="Progress-based"
          subtitle="Built from what you've actually been studying."
        >
          <div className="text-fg-variant space-y-4 text-[13px] leading-relaxed">
            <p>
              The AI picks a problem from what you&apos;ve solved or flagged recently —
              weighted toward the last two weeks — plus the occasional gap-check
              question from a neighbouring topic you haven&apos;t touched.
            </p>
            {data && !progressReady ? (
              <div className="border-outline-subtle bg-surface-container-low rounded-md border p-3">
                <p className="text-fg font-medium">
                  Solve a few questions first, then come back.
                </p>
                <p className="text-fg-muted mt-0.5 text-[12px]">
                  Progress mocks need something to build on.{" "}
                  <Link
                    href="/dsa"
                    className="text-primary underline underline-offset-2"
                  >
                    Open the DSA tracker
                  </Link>
                </p>
              </div>
            ) : (
              <div className="flex flex-wrap gap-2">
                <Stat>
                  {data?.progress.topicsInRotation ?? "–"} topic
                  {data?.progress.topicsInRotation === 1 ? "" : "s"} in rotation
                </Stat>
                <Stat>
                  {data?.progress.lastActive
                    ? `last activity ${formatDistanceToNowStrict(new Date(data.progress.lastActive), { addSuffix: true })}`
                    : "no recent activity"}
                </Stat>
              </div>
            )}
          </div>
        </ModeCard>
      </div>

      {/* ── Settings + Start ──────────────────────────────── */}
      <div className="border-outline-subtle bg-surface-container flex flex-wrap items-end gap-6 rounded-[14px] border p-5">
        <div>
          <FieldLabel>Format</FieldLabel>
          <FormatPicker />
        </div>
        <div>
          <FieldLabel>Time budget</FieldLabel>
          <Segmented
            value={duration}
            options={DURATIONS.map((d) => ({ value: d, label: `${d} min` }))}
            onChange={setDuration}
          />
        </div>
        <p className="text-fg-muted max-w-[260px] text-[12px]">
          Soft budget — the interviewer starts wrapping up near the end, but you can go
          over.
        </p>

        <Button
          size="lg"
          className="ml-auto min-w-[180px]"
          disabled={!canStart}
          onClick={doStart}
        >
          {start.isPending ? (
            <>
              <Loader2 className="h-4 w-4 motion-safe:animate-spin motion-reduce:animate-pulse" />
              Setting up…
            </>
          ) : (
            <>
              <Play className="h-4 w-4" strokeWidth={2} />
              Start mock
            </>
          )}
        </Button>
      </div>
      {mode === "company" && !companyId && data && aiConfigured && (
        <p className="text-fg-muted -mt-3 text-right text-[12px]">
          Pick a company to start.
        </p>
      )}

      {/* ── Past mocks ────────────────────────────────────── */}
      {data && data.recent.length > 0 && (
        <section className="space-y-3 pt-2">
          <div className="flex items-center justify-between">
            <h2 className="text-fg text-[18px] font-semibold">Past mocks</h2>
            <Link
              href="/mock/history"
              className="text-fg-variant hover:text-fg text-[13px] font-medium [transition:color_var(--dur-hover)_var(--ease-out)]"
            >
              View all
            </Link>
          </div>
          <HistoryGrid rows={data.recent} />
        </section>
      )}
    </div>
  );
}

// ── Small pieces ─────────────────────────────────────────────────

/**
 * Text chat vs Voice call. Persisted; the live room reads it and offers a
 * switch either way mid-interview. Voice call needs speech recognition
 * (not Firefox/Brave) — unavailable browsers stay on Text with a reason.
 */
function FormatPicker() {
  const { format, setFormat } = useCallModePref();
  const support = useSpeechSupport();
  const callAvailable = support.stt && support.tts;
  const value = format === "call" && callAvailable ? "call" : "text";

  const note =
    value === "call"
      ? "Talk like a real interview — the mic stays open and the interviewer answers out loud. It pauses while you code. Headphones recommended."
      : support.sttBlocked === "brave"
        ? "Chat by typing (AI voice available inside). Brave blocks speech recognition — use Chrome, Edge or Safari for a voice call."
        : support.sttBlocked
          ? "Chat by typing. Voice calls need Chrome, Edge or Safari."
          : "Chat by typing. You can switch to a voice call inside the room any time.";

  return (
    <div className="space-y-1.5">
      <div className="border-outline-subtle bg-surface-container-low inline-flex rounded-md border p-0.5">
        {(
          [
            { v: "text", label: "Text", Icon: Type, disabled: false },
            { v: "call", label: "Voice call", Icon: Mic, disabled: !callAvailable },
          ] as const
        ).map(({ v, label, Icon, disabled }) => (
          <button
            key={v}
            type="button"
            disabled={disabled}
            aria-pressed={value === v}
            title={
              disabled && support.sttBlocked
                ? STT_BLOCK_MESSAGE[support.sttBlocked]
                : undefined
            }
            onClick={() => setFormat(v)}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-[5px] px-3 py-1 text-[13px] font-medium",
              "[transition:background-color_var(--dur-hover)_var(--ease-out),color_var(--dur-hover)_var(--ease-out),transform_var(--dur-press)_var(--ease-out)] active:scale-[0.97]",
              "disabled:cursor-not-allowed disabled:opacity-50",
              value === v
                ? "bg-surface-container-highest text-fg shadow-[0_1px_2px_rgba(0,0,0,0.2)]"
                : "text-fg-muted hover:text-fg",
            )}
          >
            <Icon className="h-3.5 w-3.5" strokeWidth={2} />
            {label}
          </button>
        ))}
      </div>
      <p
        className="text-fg-muted max-w-[300px] text-[11.5px] leading-snug"
        title={
          value === "text" && support.sttBlocked
            ? STT_BLOCK_MESSAGE[support.sttBlocked]
            : undefined
        }
      >
        {note}
      </p>
    </div>
  );
}

function ModeCard({
  active,
  onSelect,
  icon,
  title,
  subtitle,
  children,
}: {
  active: boolean;
  onSelect: () => void;
  icon: React.ReactNode;
  title: string;
  subtitle: string;
  children: React.ReactNode;
}) {
  return (
    <section
      onClick={onSelect}
      className={cn(
        "bg-surface-container relative cursor-pointer rounded-[14px] border p-5",
        "[transition:border-color_var(--dur-hover)_var(--ease-out),box-shadow_var(--dur-hover)_var(--ease-out)]",
        active
          ? "border-primary/50 shadow-[0_0_0_3px_color-mix(in_oklab,var(--primary)_14%,transparent)]"
          : "border-outline-subtle hover:border-outline",
      )}
    >
      <button
        type="button"
        onClick={onSelect}
        aria-pressed={active}
        className="mb-4 flex w-full items-start gap-3 text-left"
      >
        <span
          className={cn(
            "grid h-8 w-8 place-items-center rounded-md [transition:background-color_var(--dur-hover)_var(--ease-out),color_var(--dur-hover)_var(--ease-out)]",
            active
              ? "bg-primary text-on-primary"
              : "bg-surface-container-high text-fg-variant",
          )}
        >
          {icon}
        </span>
        <span className="flex-1">
          <span className="text-fg block text-[15px] font-semibold">{title}</span>
          <span className="text-fg-muted block text-[12px]">{subtitle}</span>
        </span>
        <span
          className={cn(
            "grid h-5 w-5 place-items-center rounded-full border [transition:background-color_var(--dur-hover)_var(--ease-out),border-color_var(--dur-hover)_var(--ease-out)]",
            active ? "border-primary bg-primary text-on-primary" : "border-outline",
          )}
        >
          {active && <Check className="h-3 w-3" strokeWidth={3} />}
        </span>
      </button>
      {children}
    </section>
  );
}

function FieldLabel({ children }: { children: React.ReactNode }) {
  return (
    <div className="text-fg-muted mb-1.5 text-[10px] font-semibold tracking-[0.06em] uppercase">
      {children}
    </div>
  );
}

function Segmented<T extends string | number>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: Array<{ value: T; label: string }>;
  onChange: (v: T) => void;
}) {
  return (
    <div className="border-outline-subtle bg-surface-container-low inline-flex rounded-md border p-0.5">
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onChange(o.value);
          }}
          aria-pressed={o.value === value}
          className={cn(
            "rounded-[5px] px-3 py-1 text-[13px] font-medium",
            "[transition:background-color_var(--dur-hover)_var(--ease-out),color_var(--dur-hover)_var(--ease-out),transform_var(--dur-press)_var(--ease-out)] active:scale-[0.97]",
            o.value === value
              ? "bg-surface-container-highest text-fg shadow-[0_1px_2px_rgba(0,0,0,0.2)]"
              : "text-fg-muted hover:text-fg",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function Chip({
  active,
  disabled,
  title,
  children,
}: {
  active?: boolean;
  disabled?: boolean;
  title?: string;
  children: React.ReactNode;
}) {
  return (
    <span
      title={title}
      aria-disabled={disabled}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[12px] font-medium",
        active && "border-primary/40 bg-primary-container/50 text-on-primary-container",
        disabled && "border-outline-subtle text-fg-muted cursor-not-allowed opacity-60",
      )}
    >
      {children}
    </span>
  );
}

function Stat({ children }: { children: React.ReactNode }) {
  return (
    <span className="border-outline-subtle bg-surface-container-low text-fg-variant rounded-full border px-2.5 py-1 text-[12px]">
      {children}
    </span>
  );
}
