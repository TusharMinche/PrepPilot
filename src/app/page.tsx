import Link from "next/link";
import { ArrowRight, BookOpenCheck, Repeat, Mic } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { HeroReveal, StaggerReveal } from "@/components/marketing/reveal";

/*
 * Landing — first-visit surface. Emil: rare/first-time animations can carry
 * more delight than routine ones. We use a stagger on the hero and feature
 * strip; everything under 400ms with a strong ease-out.
 */
export default function LandingPage() {
  return (
    <div className="min-h-svh bg-surface text-fg">
      {/* Nav */}
      <nav className="mx-auto flex max-w-6xl items-center justify-between px-6 py-5">
        <div className="flex items-center gap-2">
          <div className="grid h-8 w-8 place-items-center rounded-md bg-primary/15 text-primary shadow-[0_0_0_1px_rgba(124,92,255,0.15)]">
            <span className="font-mono text-[13px] font-bold">P</span>
          </div>
          <span className="font-semibold tracking-tight">PrepPilot</span>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href="/sign-in"
            className={buttonVariants({ variant: "ghost", size: "sm" })}
          >
            Log in
          </Link>
          <Link
            href="/sign-up"
            className={buttonVariants({ variant: "primary", size: "sm" })}
          >
            Start free
          </Link>
        </div>
      </nav>

      {/* Hero */}
      <section className="relative overflow-hidden">
        {/* Ambient gradient — two soft radial fills, not animated (avoid
            large slow oscillations that trigger motion sensitivity) */}
        <div
          className="pointer-events-none absolute inset-0 opacity-70"
          style={{
            background:
              "radial-gradient(1200px 400px at 50% -100px, rgba(124,92,255,0.30), transparent 60%), radial-gradient(600px 300px at 20% 0%, rgba(34,211,238,0.10), transparent 60%)",
          }}
        />
        {/* Subtle grid overlay for texture */}
        <div
          className="pointer-events-none absolute inset-0 opacity-[0.06]"
          style={{
            backgroundImage:
              "linear-gradient(to right, currentColor 1px, transparent 1px), linear-gradient(to bottom, currentColor 1px, transparent 1px)",
            backgroundSize: "40px 40px",
            maskImage:
              "radial-gradient(700px 400px at 50% 0%, black 40%, transparent 75%)",
          }}
        />

        <div className="relative mx-auto max-w-5xl px-6 pb-20 pt-24 text-center">
          <HeroReveal>
            <div className="inline-flex items-center gap-2 rounded-full border border-outline-subtle bg-surface-container-low px-3 py-1 text-[12px] text-fg-variant">
              <span className="h-1.5 w-1.5 rounded-full bg-secondary" />
              AI mock interviews · voice-first
            </div>
            <h1 className="mt-6 text-5xl font-bold sm:text-6xl">
              Track your interview prep.
              <br />
              <span className="text-fg-variant">Ace it with AI.</span>
            </h1>
            <p className="mx-auto mt-6 max-w-2xl text-[17px] leading-relaxed text-fg-variant">
              The workspace for DSA, system design, and AI mock interviews.
              Import a sheet, track daily progress, revise on schedule, and
              practice with an AI coach that knows what companies actually ask.
            </p>
            <div className="mt-8 flex justify-center gap-3">
              <Link
                href="/sign-up"
                className={buttonVariants({ variant: "primary", size: "lg" })}
              >
                Start free <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href="#how"
                className={buttonVariants({ variant: "secondary", size: "lg" })}
              >
                See how it works
              </Link>
            </div>
          </HeroReveal>
        </div>
      </section>

      {/* Feature strip */}
      <section id="how" className="mx-auto max-w-5xl px-6 pb-24">
        <StaggerReveal
          className="grid gap-4 sm:grid-cols-3"
          childDelay={0.06}
          startDelay={0.15}
        >
          <FeatureCard
            icon={BookOpenCheck}
            title="Import any sheet"
            body="Striver A2Z, NeetCode 150, Blind 75 — or your own. All in one place."
          />
          <FeatureCard
            icon={Repeat}
            title="Revision built in"
            body="Daily revision list surfaces what to review, no manual chasing."
          />
          <FeatureCard
            icon={Mic}
            title="AI mock interviews"
            body="Voice interviews with company-specific questions and rubric feedback."
          />
        </StaggerReveal>
      </section>

      <footer className="border-t border-outline-subtle">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-6 text-[12px] text-fg-muted">
          <span>© {new Date().getFullYear()} PrepPilot</span>
          <span>Built for the next interview loop.</span>
        </div>
      </footer>
    </div>
  );
}

function FeatureCard({
  icon: Icon,
  title,
  body,
}: {
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  title: string;
  body: string;
}) {
  return (
    <div className="group rounded-[14px] border border-outline-subtle bg-surface-container p-6 [transition:transform_var(--dur-hover)_var(--ease-out),border-color_var(--dur-hover)_var(--ease-out),background-color_var(--dur-hover)_var(--ease-out)] hover:-translate-y-0.5 hover:border-outline hover:bg-surface-container-high">
      <div className="grid h-9 w-9 place-items-center rounded-md bg-primary/15 text-primary [transition:transform_var(--dur-hover)_var(--ease-out)] group-hover:scale-105">
        <Icon className="h-4 w-4" strokeWidth={1.75} />
      </div>
      <h3 className="mt-4 text-[15px] font-semibold text-fg">{title}</h3>
      <p className="mt-2 text-[13px] leading-relaxed text-fg-variant">{body}</p>
    </div>
  );
}
