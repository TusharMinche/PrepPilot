"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion } from "motion/react";
import {
  LayoutDashboard,
  Code2,
  Network,
  Mic,
  Map,
  BookText,
  Building2,
  BarChart3,
  Settings,
  LifeBuoy,
  Flame,
  RotateCcw,
} from "lucide-react";
import { UserButton, useAuth } from "@clerk/nextjs";
import { cn } from "@/lib/utils";
import { api } from "@/trpc/react";

/*
 * Sidebar — a single shared active pill slides between items using
 * motion `layoutId`. Apple: spatial consistency. The eye follows the pill
 * from where it was to where it lands, rather than a hard cut.
 *
 * Duration is intentionally short (~180ms) and uses a critically-damped
 * spring so it settles without bounce — sidebar is used many times/day.
 */
const nav = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/dsa", label: "DSA Tracker", icon: Code2 },
  { href: "/dsa/revise", label: "Revision", icon: RotateCcw, badge: "revision" },
  { href: "/system-design", label: "System Design", icon: Network },
  { href: "/mock", label: "Mock Interview", icon: Mic },
  { href: "/roadmap", label: "Roadmap", icon: Map },
  { href: "/notes", label: "Notes", icon: BookText },
] as const;

const nav2 = [
  { href: "/companies", label: "Companies", icon: Building2 },
  { href: "/reports", label: "Weekly Reports", icon: BarChart3 },
] as const;

export function Sidebar() {
  const pathname = usePathname();

  return (
    <aside className="flex h-svh w-[260px] shrink-0 flex-col border-r border-outline-subtle bg-surface">
      {/* Logo */}
      <div className="flex items-center gap-2 px-5 pb-6 pt-5">
        <div className="grid h-8 w-8 place-items-center rounded-md bg-primary/15 text-primary shadow-[0_0_0_1px_rgba(124,92,255,0.15)]">
          <Code2 className="h-4 w-4" strokeWidth={2} />
        </div>
        <span className="text-[15px] font-semibold tracking-tight text-fg">
          PrepPilot
        </span>
      </div>

      {/* Primary nav */}
      <nav className="flex-1 space-y-0.5 px-3">
        {nav.map((item) => (
          <NavItem
            key={item.href}
            href={item.href}
            label={item.label}
            icon={item.icon}
            active={isActive(pathname, item.href)}
            badge={"badge" in item ? item.badge : undefined}
          />
        ))}

        <div className="my-3 h-px bg-outline-subtle" />

        {nav2.map((item) => (
          <NavItem
            key={item.href}
            href={item.href}
            label={item.label}
            icon={item.icon}
            active={isActive(pathname, item.href)}
          />
        ))}
      </nav>

      {/* Footer */}
      <div className="space-y-0.5 border-t border-outline-subtle px-3 py-3">
        <StreakFlameLive />
        <NavItem
          href="/settings"
          label="Settings"
          icon={Settings}
          active={pathname.startsWith("/settings")}
        />
        <NavItem
          href="/support"
          label="Support"
          icon={LifeBuoy}
          active={pathname.startsWith("/support")}
        />
        <div className="mt-1 flex items-center gap-3 px-3 py-2">
          <UserButton
            appearance={{ elements: { userButtonAvatarBox: "h-7 w-7" } }}
          />
        </div>
      </div>
    </aside>
  );
}

/**
 * Match a nav href against the current pathname with longest-prefix wins so a
 * sub-route (e.g. /dsa/revise) doesn't also light up its parent (/dsa).
 *
 * Rule: an item is active if pathname equals it exactly, or starts with it
 * followed by "/" — AND no OTHER nav entry has a longer matching prefix.
 * We approximate that here by treating exact "/dsa" as active only when the
 * pathname is "/dsa" itself, not any deeper.
 */
function isActive(pathname: string, href: string) {
  if (pathname === href) return true;
  // "/dsa" should NOT match "/dsa/revise" (revise has its own nav item)
  if (href === "/dsa") return false;
  return pathname.startsWith(href + "/");
}

function NavItem({
  href,
  label,
  icon: Icon,
  active,
  badge,
}: {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  active: boolean;
  badge?: "revision";
}) {
  return (
    <Link
      href={href}
      className={cn(
        "relative flex items-center gap-3 rounded-md px-3 py-2 text-[13px] font-medium",
        "[transition:color_var(--dur-hover)_var(--ease-out)]",
        active ? "text-on-primary-container" : "text-fg-variant hover:text-fg",
      )}
    >
      {active && (
        <motion.span
          layoutId="sidebar-active-pill"
          className="absolute inset-0 -z-0 rounded-md bg-primary-container/60 ring-1 ring-inset ring-primary/20"
          transition={{ type: "spring", bounce: 0, duration: 0.28 }}
        />
      )}
      <span className="relative z-10 flex flex-1 items-center gap-3">
        <Icon className="h-4 w-4 shrink-0" strokeWidth={1.75} />
        <span className="flex-1">{label}</span>
        {badge === "revision" ? <RevisionBadge active={active} /> : null}
      </span>
    </Link>
  );
}

/**
 * Live count next to the Revision nav item. Fetches lazily via tRPC; only
 * rendered once we have a signed-in Clerk session so the fetch doesn't 401
 * on the marketing page (where the sidebar isn't shown anyway, but the
 * guard is cheap defense in depth).
 */
function RevisionBadge({ active }: { active: boolean }) {
  const { isSignedIn } = useAuth();
  const { data } = api.dsa.revision.getCount.useQuery(undefined, {
    enabled: !!isSignedIn,
    refetchOnWindowFocus: true,
  });
  const count = data?.count ?? 0;
  if (count === 0) return null;

  return (
    <span
      className={cn(
        "min-w-[20px] rounded-full px-1.5 text-center text-[10px] font-semibold tabular-nums",
        active
          ? "bg-warning/25 text-warning"
          : "bg-warning/20 text-warning",
      )}
    >
      {count >= (data?.cap ?? 10) ? `${data?.cap ?? 10}+` : count}
    </span>
  );
}

/*
 * StreakFlameLive — reads the real streak via tRPC. Kept static (no pulse)
 * because it's on-screen the whole session. The flame goes muted at 0 so
 * a fresh account doesn't scream "warning" — it just quietly waits.
 */
function StreakFlameLive() {
  const { isSignedIn } = useAuth();
  const { data } = api.stats.getStreak.useQuery(undefined, {
    enabled: !!isSignedIn,
    refetchOnWindowFocus: true,
  });
  const days = data?.current ?? 0;
  const label =
    days === 0
      ? "No streak yet"
      : `${days} ${days === 1 ? "Day" : "Days"} Streak`;
  return (
    <div className="flex items-center gap-2 rounded-md px-3 py-2">
      <Flame
        className={cn(
          "h-4 w-4",
          days === 0 ? "text-fg-muted" : "text-warning",
        )}
        strokeWidth={2}
      />
      <span
        className={cn(
          "text-[13px] font-medium",
          days === 0 ? "text-fg-muted" : "text-fg",
        )}
      >
        {label}
      </span>
    </div>
  );
}
