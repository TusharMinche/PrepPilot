import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

/*
 * Button motion (Emil + Apple):
 * - Never `transition: all` — we specify transform + background separately.
 * - Press feedback lives on `:active` at scale(0.97), 100ms. Instant on
 *   pointer-down, snappy on release.
 * - Custom cubic-bezier from --ease-out; built-in ease-out is too soft.
 * - Origin defaults to center (buttons aren't popovers).
 */
const buttonVariants = cva(
  [
    "group inline-flex items-center justify-center gap-2 whitespace-nowrap font-medium",
    "will-change-transform",
    "[transition:transform_var(--dur-press)_var(--ease-out),background-color_var(--dur-hover)_var(--ease-out),border-color_var(--dur-hover)_var(--ease-out),color_var(--dur-hover)_var(--ease-out),opacity_var(--dur-hover)_var(--ease-out)]",
    "disabled:pointer-events-none disabled:opacity-50",
    "active:scale-[0.97]",
  ],
  {
    variants: {
      variant: {
        primary:
          "bg-primary text-on-primary hover:bg-primary-hover shadow-[0_1px_0_rgba(255,255,255,0.08)_inset,0_1px_2px_rgba(0,0,0,0.25)]",
        secondary:
          "bg-surface-container text-fg border border-outline-subtle hover:border-outline hover:bg-surface-high",
        ghost: "text-fg-variant hover:text-fg hover:bg-surface-container/60",
        danger: "bg-danger text-white hover:opacity-90",
        outline:
          "border border-outline-subtle text-fg hover:bg-surface-container",
      },
      size: {
        sm: "h-8 px-3 text-[13px] rounded-[6px]",
        md: "h-9 px-4 text-[14px] rounded-[8px]",
        lg: "h-11 px-6 text-[15px] rounded-[10px]",
        icon: "h-9 w-9 rounded-[8px]",
      },
    },
    defaultVariants: { variant: "primary", size: "md" },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, ...props }, ref) => (
    <button
      ref={ref}
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  ),
);
Button.displayName = "Button";

export { buttonVariants };
