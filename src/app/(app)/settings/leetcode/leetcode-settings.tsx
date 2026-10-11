"use client";

import { useState } from "react";
import { formatDistanceToNowStrict } from "date-fns";
import { CheckCircle2, Code2, Link2, RefreshCw, Unlink } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/trpc/react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * Settings — LeetCode link.
 *
 * Three states:
 *   not linked  → username input + Link button
 *   linked      → status + Sync now + Unlink
 *   verifying   → inline loader on the Link / Verify button
 *
 * The periodic sync runs every 15 min via Inngest. Sync Now kicks the same
 * worker on-demand. Unlink clears the user row but doesn't un-solve anything
 * — once a question is marked Solved, it stays Solved.
 */
export function LeetcodeSettings() {
  const utils = api.useUtils();
  const { data, isLoading } = api.leetcode.getStatus.useQuery();
  const [username, setUsername] = useState("");

  const link = api.leetcode.linkUsername.useMutation({
    onSuccess: () => {
      utils.leetcode.getStatus.invalidate();
      setUsername("");
      toast.success("Linked. First sync queued — AC's will appear within a minute.");
    },
    onError: (e) => toast.error(e.message),
  });

  const unlink = api.leetcode.unlink.useMutation({
    onSuccess: () => {
      utils.leetcode.getStatus.invalidate();
      toast.success("Unlinked. Your solved count stays.");
    },
    onError: (e) => toast.error(e.message),
  });

  const sync = api.leetcode.syncNow.useMutation({
    onSuccess: () => {
      toast.success("Sync queued. Refresh in a minute.");
      // Give the worker a beat, then re-fetch.
      window.setTimeout(() => utils.leetcode.getStatus.invalidate(), 15_000);
    },
    onError: (e) => toast.error(e.message),
  });

  if (isLoading || !data) {
    return (
      <div className="mx-auto max-w-3xl space-y-4">
        <div className="h-8 w-64 animate-pulse rounded bg-surface-container-low" />
        <div className="h-40 animate-pulse rounded-[14px] border border-outline-subtle bg-surface-container-low" />
      </div>
    );
  }

  const linked = !!data.username;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <header>
        <h1 className="text-3xl font-bold">LeetCode</h1>
        <p className="mt-1 text-[14px] text-fg-variant">
          Link your LeetCode username and we&apos;ll auto-mark questions
          Solved when you accept a submission there. Runs every 15 minutes.
        </p>
      </header>

      <section className="rounded-[14px] border border-outline-subtle bg-surface-container p-5">
        {linked ? (
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <div className="grid h-10 w-10 place-items-center rounded-md bg-success/15 text-success">
                <CheckCircle2 className="h-5 w-5" strokeWidth={2} />
              </div>
              <div className="flex-1">
                <div className="text-[14px] font-semibold text-fg">
                  Linked as{" "}
                  <a
                    href={`https://leetcode.com/u/${data.username}/`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-mono text-primary hover:underline"
                  >
                    {data.username}
                  </a>
                </div>
                <div className="mt-0.5 text-[12px] text-fg-variant">
                  Last synced{" "}
                  {data.lastSyncedAt
                    ? formatDistanceToNowStrict(new Date(data.lastSyncedAt), {
                        addSuffix: true,
                      })
                    : "not yet — first sync queued"}
                  {" · "}
                  <strong>{data.autoSolvedCount}</strong> solved on PrepPilot
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => sync.mutate()}
                disabled={sync.isPending}
              >
                <RefreshCw
                  className={cn(
                    "h-3.5 w-3.5",
                    sync.isPending && "motion-safe:animate-spin",
                  )}
                  strokeWidth={2}
                />
                {sync.isPending ? "Queuing…" : "Sync now"}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => unlink.mutate()}
                disabled={unlink.isPending}
                className="text-fg-variant hover:text-danger"
              >
                <Unlink className="h-3.5 w-3.5" strokeWidth={2} />
                Unlink
              </Button>
            </div>
          </div>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const u = username.trim();
              if (u) link.mutate({ username: u });
            }}
            className="space-y-3"
          >
            <label className="block">
              <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-fg-muted">
                <Code2 className="h-3 w-3" strokeWidth={2} />
                LeetCode username
              </div>
              <input
                autoFocus
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="e.g. tusharminche"
                className="w-full rounded-md border border-outline-subtle bg-surface-container-low px-3 py-2 font-mono text-[13px] text-fg placeholder:text-fg-muted focus:border-outline focus:outline-none"
                disabled={link.isPending}
              />
              <p className="mt-1.5 text-[11px] text-fg-muted">
                Open your profile at{" "}
                <code className="rounded bg-surface-container-low px-1 py-0.5">
                  leetcode.com/u/&lt;username&gt;
                </code>{" "}
                to find it.
              </p>
            </label>
            <Button
              type="submit"
              size="md"
              disabled={!username.trim() || link.isPending}
            >
              <Link2 className="h-3.5 w-3.5" strokeWidth={2} />
              {link.isPending ? "Verifying with LeetCode…" : "Link account"}
            </Button>
          </form>
        )}
      </section>

      <section className="rounded-[14px] border border-outline-subtle bg-surface-container-low p-5">
        <h2 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-fg-muted">
          How it works
        </h2>
        <ul className="mt-3 space-y-2 text-[13px] leading-relaxed text-fg-variant">
          <li>
            Every 15 minutes we pull your 20 most recent{" "}
            <strong>Accepted</strong> submissions from LeetCode&apos;s public
            API — no credentials needed.
          </li>
          <li>
            Each AC is matched against the sheets you&apos;re enrolled in. A
            match flips Solved to true with the LC accept time.
          </li>
          <li>
            Not on LeetCode (Striver basics, pattern printing)? Solve locally
            and tick Solved manually — those stay in your control.
          </li>
          <li>
            Unlinking clears the connection but keeps every solve already
            recorded.
          </li>
        </ul>
      </section>
    </div>
  );
}
