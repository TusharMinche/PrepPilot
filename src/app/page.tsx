import Link from "next/link";
import { ArrowRight, Building2, Code2, FileText, ListChecks } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Logo } from "@/components/app/logo";
import { HeroReveal } from "@/components/marketing/reveal";

/*
 * Landing. Split hero: what PrepPilot does on the left, a preview of a live
 * call and the report it produces on the right. Mono timestamps are the
 * signature — every answer is tied to the moment it was said.
 */
export default function LandingPage() {
  return (
    <div className="min-h-svh bg-background text-fg">
      <nav className="mx-auto flex h-16 max-w-6xl items-center justify-between px-6">
        <Logo />
        <div className="flex items-center gap-5">
          <Link href="/sign-in" className="text-[14px] text-fg-variant [transition:color_var(--dur-hover)_var(--ease-out)] hover:text-fg">
            Log in
          </Link>
          <Link href="/sign-up" className={buttonVariants({ size: "sm" })}>
            Get started
          </Link>
        </div>
      </nav>

      {/* Hero */}
      <section className="mx-auto grid max-w-6xl items-center gap-12 px-6 py-16 lg:min-h-[calc(100svh-64px)] lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:gap-16 lg:py-12">
        <HeroReveal>
          <h1 className="font-display text-[44px] leading-[1.05] tracking-[-0.02em] text-fg sm:text-[64px]">
            Rehearse the interview out loud
          </h1>
          <p className="mt-6 max-w-[36rem] text-[18px] leading-[1.6] text-fg-variant">
            PrepPilot interviews you by voice on your resume, a company&apos;s recent rounds or a live
            coding problem. Then it scores every answer and shows you what a stronger one sounds like.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Link href="/sign-up" className={buttonVariants({ size: "lg" })}>
              Get started <ArrowRight className="h-4 w-4" strokeWidth={1.5} />
            </Link>
            <Link href="#how" className={buttonVariants({ variant: "secondary", size: "lg" })}>
              How it works
            </Link>
          </div>
        </HeroReveal>

        <CallPreview />
      </section>

      {/* How it works */}
      <section id="how" className="border-t border-outline-subtle">
        <div className="mx-auto max-w-6xl px-6 py-24">
          <h2 className="max-w-xl text-[32px] font-medium leading-tight tracking-[-0.01em]">
            Three kinds of round, one honest report
          </h2>
          <div className="mt-12 grid gap-x-12 gap-y-10 sm:grid-cols-2">
            <Step
              icon={FileText}
              title="Resume interview"
              body="Upload your resume as a PDF. Alex asks about your projects: why you made each choice, what broke and what was yours."
            />
            <Step
              icon={Building2}
              title="Company rounds"
              body="Pick a company, role and level. The rounds and questions come from recent interview reports and LeetCode's company lists, each linked to its source."
            />
            <Step
              icon={Code2}
              title="Live coding"
              body="A LeetCode problem from topics you've solved. Explain your approach, code it while Alex stays quiet, then walk through it together."
            />
            <Step
              icon={ListChecks}
              title="The report"
              body="A score, four criteria and every question rated, with what you said and a stronger answer. The full transcript keeps its timestamps."
            />
          </div>
        </div>
      </section>

      <footer className="border-t border-outline-subtle">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-6 text-[13px] text-fg-muted">
          <span>© {new Date().getFullYear()} PrepPilot</span>
          <Link href="/sign-in" className="[transition:color_var(--dur-hover)_var(--ease-out)] hover:text-fg">
            Log in
          </Link>
        </div>
      </footer>
    </div>
  );
}

function Step({
  icon: Icon,
  title,
  body,
}: {
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  title: string;
  body: string;
}) {
  return (
    <div className="border-t border-outline-subtle pt-6">
      <div className="flex items-center gap-2.5">
        <Icon className="h-4 w-4 text-fg-muted" strokeWidth={1.5} />
        <h3 className="text-[16px] font-medium text-fg">{title}</h3>
      </div>
      <p className="mt-3 max-w-[30rem] text-[15px] leading-[1.6] text-fg-variant">{body}</p>
    </div>
  );
}

/* ── Product preview ─────────────────────────────────────────── */

const LINES: Array<{ at: string; who: "Alex" | "You"; text: string }> = [
  { at: "04:12", who: "Alex", text: "Tell me about a time you disagreed with your manager on a technical call." },
  {
    at: "04:20",
    who: "You",
    text: "On our mobile-money launch, my manager wanted a fixed callback timeout. Partners settle late, so I proposed a reconciliation job instead and showed him two weeks of late callbacks.",
  },
  { at: "05:02", who: "Alex", text: "What did you build yourself, and how did it end?" },
];

const CRITERIA: Array<[string, number]> = [
  ["Communication", 7],
  ["Structure (STAR)", 6],
  ["Ownership & impact", 8],
  ["Values fit", 7],
];

function CallPreview() {
  return (
    <div className="relative" aria-label="Preview of a live interview and its report" role="img">
      {/* Call window */}
      <div className="rounded-[16px] border border-outline-subtle bg-surface-container">
        <div className="flex h-12 items-center gap-3 border-b border-outline-subtle px-4">
          <span className="h-2 w-2 rounded-full bg-primary" />
          <span className="text-[13px] text-fg">Amazon · Behavioural</span>
          <span className="ml-auto font-mono text-[12px] tabular-nums text-fg-muted">11:48 left</span>
        </div>
        <ol className="space-y-4 px-5 pb-24 pt-5">
          {LINES.map((l) => (
            <li key={l.at} className="grid grid-cols-[44px_1fr] gap-3">
              <span className="pt-0.5 font-mono text-[12px] tabular-nums text-fg-muted">{l.at}</span>
              <p className="text-[14px] leading-[1.55] text-fg-variant">
                <span className={l.who === "Alex" ? "text-primary-ink" : "text-fg"}>{l.who} </span>
                {l.text}
              </p>
            </li>
          ))}
        </ol>
      </div>

      {/* Report card, overlapping the call */}
      <div className="relative z-10 -mt-16 ml-auto w-[min(100%,340px)] rounded-[16px] border border-outline bg-surface-container-high p-5 shadow-[0_16px_40px_rgba(0,0,0,0.35)] sm:mr-[-16px]">
        <div className="flex items-end justify-between">
          <div>
            <p className="text-[12px] text-fg-muted">Report</p>
            <p className="mt-1 flex items-baseline gap-1.5">
              <span className="text-[40px] font-medium leading-none tabular-nums text-primary-ink">71</span>
              <span className="text-[13px] text-fg-muted">/ 100</span>
            </p>
          </div>
          <span className="rounded-[6px] bg-success/15 px-2 py-0.5 text-[12px] text-success">Hire</span>
        </div>
        <ul className="mt-4 space-y-2.5">
          {CRITERIA.map(([name, score]) => (
            <li key={name}>
              <div className="flex justify-between text-[12px]">
                <span className="text-fg-variant">{name}</span>
                <span className="font-mono tabular-nums text-fg-muted">{score}/10</span>
              </div>
              <div className="mt-1 h-1 rounded-full bg-surface-container-highest">
                <div className="h-full rounded-full bg-fg-variant" style={{ width: `${score * 10}%` }} />
              </div>
            </li>
          ))}
        </ul>
        <p className="mt-4 border-t border-outline-subtle pt-3 text-[12px] leading-[1.5] text-fg-variant">
          <span className="font-mono text-fg-muted">04:20 </span>
          Strong example. Say the result in numbers: how many late callbacks the job recovered.
        </p>
      </div>
    </div>
  );
}
