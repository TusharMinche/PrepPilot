"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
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
} from "lucide-react";
import { UserButton } from "@clerk/nextjs";
import { cn } from "@/lib/utils";

const nav = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/dsa", label: "DSA Tracker", icon: Code2 },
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
      <div className="flex items-center gap-2 px-5 pt-5 pb-6">
        <div className="grid h-8 w-8 place-items-center rounded-md bg-primary/15 text-primary">
          <Code2 className="h-4 w-4" strokeWidth={2} />
        </div>
        <span className="text-[15px] font-semibold tracking-tight text-fg">
          PrepPilot
        </span>
      </div>

      {/* Primary nav */}
      <nav className="flex-1 space-y-0.5 px-3">
        {nav.map((item) => (
          <NavItem key={item.href} {...item} active={pathname.startsWith(item.href)} />
        ))}

        <div className="my-3 h-px bg-outline-subtle" />

        {nav2.map((item) => (
          <NavItem key={item.href} {...item} active={pathname.startsWith(item.href)} />
        ))}
      </nav>

      {/* Footer */}
      <div className="border-t border-outline-subtle px-3 py-3 space-y-0.5">
        <div className="flex items-center gap-2 rounded-md px-3 py-2">
          <Flame className="h-4 w-4 text-warning" />
          <span className="text-[13px] font-medium text-fg">12 Day Streak</span>
        </div>
        <NavItem href="/settings" label="Settings" icon={Settings} active={pathname.startsWith("/settings")} />
        <NavItem href="/support" label="Support" icon={LifeBuoy} active={pathname.startsWith("/support")} />
        <div className="flex items-center gap-3 px-3 py-2 mt-1">
          <UserButton
            appearance={{ elements: { userButtonAvatarBox: "h-7 w-7" } }}
          />
        </div>
      </div>
    </aside>
  );
}

function NavItem({
  href,
  label,
  icon: Icon,
  active,
}: {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  active: boolean;
}) {
  return (
    <Link
      href={href}
      className={cn(
        "flex items-center gap-3 rounded-md px-3 py-2 text-[13px] font-medium transition-colors",
        active
          ? "bg-primary-container/60 text-on-primary-container"
          : "text-fg-variant hover:bg-surface-container hover:text-fg",
      )}
    >
      <Icon className="h-4 w-4 shrink-0" strokeWidth={1.75} />
      <span>{label}</span>
    </Link>
  );
}
