import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

/* Cards: a raised surface with a hairline. Interactive cards step their surface on hover. */
const cardVariants = cva(
  [
    "rounded-[14px] border border-outline-subtle bg-surface-container",
    "[transition:border-color_var(--dur-hover)_var(--ease-out),background-color_var(--dur-hover)_var(--ease-out)]",
  ],
  {
    variants: {
      variant: {
        static: "",
        interactive:
          "cursor-pointer hover:border-outline hover:bg-surface-container-high",
        elevated: "bg-surface-container-high",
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
