import Link from "next/link";
import { Bell, ChevronRight, Code2 } from "lucide-react";

/**
 * Settings hub. Lands here when the user clicks Settings in the sidebar;
 * cards link to each sub-area. Add new rows as more settings surfaces land.
 */
const sections = [
  {
    href: "/settings/leetcode",
    icon: Code2,
    title: "LeetCode",
    desc: "Link your LC account so Accepted submissions auto-mark Solved.",
  },
  {
    href: "/settings/notifications",
    icon: Bell,
    title: "Notifications",
    desc: "Daily revision reminder, weekly report, per-channel toggles.",
  },
] as const;

export default function SettingsHub() {
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <header>
        <h1 className="text-3xl font-bold">Settings</h1>
        <p className="mt-1 text-[14px] text-fg-variant">
          Account preferences live here.
        </p>
      </header>

      <ul className="space-y-2">
        {sections.map((s) => (
          <li key={s.href}>
            <Link
              href={s.href}
              className="group flex items-center gap-4 rounded-[14px] border border-outline-subtle bg-surface-container p-5 [transition:border-color_var(--dur-hover)_var(--ease-out),background-color_var(--dur-hover)_var(--ease-out)] hover:border-outline hover:bg-surface-container-high"
            >
              <div className="grid h-10 w-10 shrink-0 place-items-center rounded-md bg-primary/15 text-primary">
                <s.icon className="h-4 w-4" strokeWidth={1.75} />
              </div>
              <div className="flex-1">
                <div className="text-[15px] font-semibold text-fg">
                  {s.title}
                </div>
                <div className="mt-0.5 text-[13px] text-fg-variant">{s.desc}</div>
              </div>
              <ChevronRight
                className="h-4 w-4 text-fg-muted [transition:transform_var(--dur-hover)_var(--ease-out)] group-hover:translate-x-0.5 group-hover:text-fg-variant"
                strokeWidth={1.75}
              />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
