import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

/*
 * Cards. Static variant has no motion. Interactive variant lifts subtly on
 * hover with a gentle border and shadow shift — under 200ms, transform-only.
 */
const cardVariants = cva(
  [
    "rounded-[14px] border border-outline-subtle bg-surface-container",
    "will-change-transform",
    "[transition:transform_var(--dur-hover)_var(--ease-out),border-color_var(--dur-hover)_var(--ease-out),background-color_var(--dur-hover)_var(--ease-out)]",
  ],
  {
    variants: {
      variant: {
        static: "",
        interactive:
          "cursor-pointer hover:border-outline hover:bg-surface-container-high active:scale-[0.995]",
        elevated:
          "bg-surface-container-high shadow-[0_1px_0_rgba(255,255,255,0.03)_inset]",
      },
      padding: {
        none: "",
        sm: "p-4",
        md: "p-5",
        lg: "p-6",
      },
    },
    defaultVariants: { variant: "static", padding: "md" },
  },
);

export interface CardProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof cardVariants> {}

export const Card = React.forwardRef<HTMLDivElement, CardProps>(
  ({ className, variant, padding, ...props }, ref) => (
    <div
      ref={ref}
      className={cn(cardVariants({ variant, padding }), className)}
      {...props}
    />
  ),
);
Card.displayName = "Card";
