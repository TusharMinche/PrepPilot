"use client";

import { useRef, useState, useSyncExternalStore } from "react";

const ROUNDS = [
  {
    id: "resume",
    name: "Resume",
    minutes: 15,
    line: "Alex asks about the projects on your resume: the choices, what broke, what was yours.",
    criteria: ["Communication", "Technical depth", "Problem solving", "Ownership and impact"],
  },
  {
    id: "technical",
    name: "Technical",
    minutes: 15,
    line: "Your projects, then the fundamentals candidates report from that company, then one practical scenario.",
    criteria: ["Communication", "Technical depth", "CS fundamentals", "Problem solving"],
  },
  {
    id: "behavioural",
    name: "Behavioural",
    minutes: 15,
    line: "Real situations from your work, in the company's style. Alex asks what you did, not the team.",
    criteria: ["Communication", "Structure (STAR)", "Ownership and impact", "Values fit"],
  },
  {
    id: "dsa",
    name: "DSA",
    minutes: 30,
    line: "One LeetCode problem from topics you've solved. Approach first, then code while Alex stays quiet.",
    criteria: ["Problem solving", "Code correctness", "Complexity and optimization", "Communication"],
  },
  {
    id: "lld",
    name: "Low-level design",
    minutes: 30,
    line: "A design question the company was reported asking: requirements, the main classes, then follow-ups.",
    criteria: ["Requirements and scoping", "Object-oriented design", "Extensibility and patterns", "Communication"],
  },
] as const;

/**
 * Round types behind a segmented control. Without script every panel
 * shows in order; once hydrated, only the selected one does.
 */
export function RoundSwitcher() {
  // false during server render and hydration, true once running in the browser
  const ready = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
  const [active, setActive] = useState(0);
  const tabs = useRef<Array<HTMLButtonElement | null>>([]);

  function onKey(e: React.KeyboardEvent, i: number) {
    const dir = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!dir) return;
    e.preventDefault();
    const next = (i + dir + ROUNDS.length) % ROUNDS.length;
    setActive(next);
    tabs.current[next]?.focus();
  }

  return (
    <div>
      {ready ? (
        <div className="seg" role="tablist" aria-label="Round type">
          {ROUNDS.map((r, i) => (
            <button
              key={r.id}
              ref={(el) => {
                tabs.current[i] = el;
              }}
              role="tab"
              id={`round-tab-${r.id}`}
              aria-selected={active === i}
              aria-controls={`round-${r.id}`}
              tabIndex={active === i ? 0 : -1}
              onClick={() => setActive(i)}
              onKeyDown={(e) => onKey(e, i)}
            >
              {r.name}
            </button>
          ))}
        </div>
      ) : null}
      {ROUNDS.map((r, i) => (
        <section
          key={r.id}
          id={`round-${r.id}`}
          className="panel"
          role={ready ? "tabpanel" : undefined}
          aria-labelledby={ready ? `round-tab-${r.id}` : undefined}
          aria-label={ready ? undefined : `${r.name} round`}
          hidden={ready && active !== i}
        >
          <div>
            <p className="panel-figure num">{r.minutes}</p>
            <p className="panel-unit">minutes, {r.name.toLowerCase()} round</p>
          </div>
          <div className="panel-body">
            <p>{r.line}</p>
            <div>
              <p className="criteria-caption">Scored on</p>
              <ul className="criteria">
                {r.criteria.map((c) => (
                  <li key={c}>{c}</li>
                ))}
              </ul>
            </div>
          </div>
        </section>
      ))}
    </div>
  );
}
