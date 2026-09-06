/**
 * Fullscreen practice shell. A sibling of (app), so it deliberately does NOT
 * inherit the sidebar + topbar — the practice route owns the whole viewport
 * (its own thin top bar, two panes that scroll independently, page never
 * scrolls). Root providers (theme, tRPC, Clerk, Toaster) still wrap it.
 */
export default function PracticeLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="h-svh overflow-hidden bg-background text-fg">{children}</div>
  );
}
