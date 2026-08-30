"use client";

import { motion, useReducedMotion } from "motion/react";
import * as React from "react";

/*
 * Hero reveal — one motion element that fades and lifts on mount.
 * ease-out (Emil's strong curve) so movement is fastest at the start
 * where the eye first catches it.
 *
 * Respects prefers-reduced-motion by disabling the transform and shortening
 * to a plain opacity fade.
 */
export function HeroReveal({ children }: { children: React.ReactNode }) {
  const reduced = useReducedMotion();
  return (
    <motion.div
      initial={{ opacity: 0, y: reduced ? 0 : 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{
        duration: reduced ? 0.15 : 0.4,
        ease: [0.23, 1, 0.32, 1],
      }}
    >
      {children}
    </motion.div>
  );
}

/*
 * StaggerReveal — parents children with 50-80ms delays between them.
 * Emil: stagger reads more natural than everything landing at once. Never
 * block interaction while stagger is playing (it's decorative).
 */
export function StaggerReveal({
  children,
  className,
  childDelay = 0.06,
  startDelay = 0.1,
}: {
  children: React.ReactNode;
  className?: string;
  childDelay?: number;
  startDelay?: number;
}) {
  const reduced = useReducedMotion();
  const items = React.Children.toArray(children);

  return (
    <div className={className}>
      {items.map((child, i) => (
        <motion.div
          key={i}
          initial={{ opacity: 0, y: reduced ? 0 : 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{
            duration: reduced ? 0.15 : 0.35,
            delay: reduced ? 0 : startDelay + i * childDelay,
            ease: [0.23, 1, 0.32, 1],
          }}
        >
          {child}
        </motion.div>
      ))}
    </div>
  );
}
