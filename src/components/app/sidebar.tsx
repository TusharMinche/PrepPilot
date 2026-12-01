"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { LayoutDashboard, Mic } from "lucide-react";
import { UserButton } from "@clerk/nextjs";
import { Logo } from "@/components/app/logo";
import { cn } from "@/lib/utils";

const nav = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/practice", label: "Practice", icon: Mic },
] as const;

export function Sidebar() {
  const pathname = usePathname();

  return (
    <aside className="sticky top-0 flex h-svh w-[248px] shrink-0 flex-col border-r border-outline-subtle bg-surface-container-lowest">
      <div className="flex h-14 items-center px-5">
        <Link href="/dashboard" aria-label="PrepPilot home">
          <Logo />
        </Link>
      </div>

      <nav className="flex-1 space-y-1 px-3 pt-2">
        {nav.map((item) => (
          <NavItem
            key={item.href}
            href={item.href}
            label={item.label}
            icon={item.icon}
            active={pathname === item.href || pathname.startsWith(item.href + "/")}
          />
        ))}
      </nav>

      <div className="border-t border-outline-subtle px-5 py-4">
        <UserButton appearance={{ elements: { userButtonAvatarBox: "h-7 w-7" } }} />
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
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex h-9 items-center gap-2.5 rounded-[8px] px-3 text-[14px]",
        "[transition:color_var(--dur-hover)_var(--ease-out),background-color_var(--dur-hover)_var(--ease-out)]",
        active
          ? "bg-surface-container-high text-fg shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]"
          : "text-fg-variant hover:bg-surface-container hover:text-fg",
      )}
    >
      <Icon className={cn("h-4 w-4 shrink-0", active ? "text-fg" : "text-fg-muted")} strokeWidth={1.5} />
      {label}
    </Link>
  );
}
