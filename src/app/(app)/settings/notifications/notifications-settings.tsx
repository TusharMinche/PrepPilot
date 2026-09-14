"use client";

import { useEffect, useState } from "react";
import { Send } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/trpc/react";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";

type EventKey =
  | "dailyPlan"
  | "revisionReminder"
  | "weeklyReport"
  | "mockReminder"
  | "streakAtRisk";

const EVENT_LABELS: Array<{
  key: EventKey;
  title: string;
  desc: string;
  wired: boolean;
}> = [
  {
    key: "revisionReminder",
    title: "Daily revision reminder",
    desc: "Morning email listing today's revision queue (if any).",
    wired: true,
  },
  {
    key: "weeklyReport",
    title: "Weekly report",
    desc: "Sunday recap — solves, streak, revision debt for the week.",
    wired: true,
  },
  {
    key: "dailyPlan",
    title: "Daily plan",
    desc: "Morning summary of the day's suggested new questions.",
    wired: false,
  },
  {
    key: "mockReminder",
    title: "Mock interview reminder",
    desc: "Nudge before a scheduled mock interview.",
    wired: false,
  },
  {
    key: "streakAtRisk",
    title: "Streak at risk",
    desc: "Evening ping when you haven't touched anything today and a streak is about to break.",
    wired: false,
  },
];

export function NotificationsSettings() {
  const utils = api.useUtils();
  const { data: prefs, isLoading } = api.notifications.getPrefs.useQuery();
  const [local, setLocal] = useState<typeof prefs | undefined>(prefs);

  useEffect(() => {
    if (prefs && !local) setLocal(prefs);
  }, [prefs, local]);

  const update = api.notifications.updatePrefs.useMutation({
    onSuccess: () => {
      utils.notifications.getPrefs.invalidate();
      toast.success("Preferences saved");
    },
    onError: (e) => toast.error(e.message),
  });

  const sendTest = api.notifications.sendTestEmail.useMutation({
    onSuccess: () =>
      toast.success("Test email queued — check your inbox in ~30s"),
    onError: (e) => toast.error(e.message),
  });

  const state = local ?? prefs;

  const setChannel = (channel: "email" | "push", next: boolean) => {
    if (!state) return;
    const merged = { ...state, [channel]: next };
    setLocal(merged);
    update.mutate(merged);
  };

  const setEvent = (key: EventKey, next: boolean) => {
    if (!state) return;
    const merged = { ...state, events: { ...state.events, [key]: next } };
    setLocal(merged);
    update.mutate(merged);
  };

  if (isLoading || !state) {
    return (
      <div className="mx-auto max-w-3xl space-y-4">
        <div className="h-8 w-64 animate-pulse rounded bg-surface-container-low" />
        <div className="h-40 animate-pulse rounded-[14px] border border-outline-subtle bg-surface-container-low" />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <header>
        <h1 className="text-3xl font-bold">Notifications</h1>
        <p className="mt-1 text-[14px] text-fg-variant">
          How and when PrepPilot reaches you. Changes save automatically.
        </p>
      </header>

      {/* Channels */}
      <section className="rounded-[14px] border border-outline-subtle bg-surface-container p-5">
        <h2 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-fg-muted">
          Channels
        </h2>
        <div className="mt-3 space-y-3">
          <SettingsRow
            title="Email"
            desc="Delivered via Resend to your account email."
            control={
              <Switch
                checked={state.email}
                onCheckedChange={(v) => setChannel("email", v)}
                aria-label="Toggle email channel"
              />
            }
          />
          <SettingsRow
            title="Web push"
            desc="Not yet wired — coming in a future update."
            control={
              <Switch
                checked={state.push}
                onCheckedChange={(v) => setChannel("push", v)}
                disabled
                aria-label="Toggle web push"
              />
            }
          />
        </div>
      </section>

      {/* Events */}
      <section className="rounded-[14px] border border-outline-subtle bg-surface-container p-5">
        <div className="flex items-center justify-between">
          <h2 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-fg-muted">
            Events
          </h2>
          <span className="text-[11px] text-fg-muted">
            Master email toggle above applies to all.
          </span>
        </div>
        <div className="mt-3 divide-y divide-outline-subtle">
          {EVENT_LABELS.map((ev) => (
            <SettingsRow
              key={ev.key}
              title={
                <span className="flex items-center gap-2">
                  {ev.title}
                  {!ev.wired && (
                    <span className="rounded-full border border-outline-subtle bg-surface-container-low px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-fg-muted">
                      Soon
                    </span>
                  )}
                </span>
              }
              desc={ev.desc}
              control={
                <Switch
                  checked={state.events[ev.key]}
                  onCheckedChange={(v) => setEvent(ev.key, v)}
                  disabled={!ev.wired || !state.email}
                  aria-label={`Toggle ${ev.title}`}
                />
              }
            />
          ))}
        </div>
      </section>

      {/* Test send */}
      <section className="rounded-[14px] border border-outline-subtle bg-surface-container p-5">
        <h2 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-fg-muted">
          Preview
        </h2>
        <div className="mt-3 flex items-center justify-between gap-4">
          <p className="max-w-md text-[13px] text-fg-variant">
            Send a copy of the daily revision email to yourself using
            today&apos;s actual queue (even if the queue is empty).
          </p>
          <Button
            variant="secondary"
            size="md"
            onClick={() => sendTest.mutate()}
            disabled={sendTest.isPending || !state.email}
          >
            <Send className="h-3.5 w-3.5" strokeWidth={2} />
            {sendTest.isPending ? "Queuing…" : "Send test email"}
          </Button>
        </div>
      </section>
    </div>
  );
}

function SettingsRow({
  title,
  desc,
  control,
}: {
  title: React.ReactNode;
  desc: string;
  control: React.ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-4 py-3 first:pt-0 last:pb-0">
      <div>
        <div className="text-[14px] font-medium text-fg">{title}</div>
        <div className="mt-0.5 text-[12px] text-fg-variant">{desc}</div>
      </div>
      <div className="shrink-0 pt-0.5">{control}</div>
    </div>
  );
}
