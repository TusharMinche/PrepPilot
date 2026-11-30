/**
 * Fullscreen shell for the live interview room — no sidebar or topbar, so
 * the call owns the viewport. Root providers (theme, tRPC, Clerk, toaster)
 * still wrap it.
 */
export default function RoomLayout({ children }: { children: React.ReactNode }) {
  return <div className="min-h-svh bg-background text-fg">{children}</div>;
}
