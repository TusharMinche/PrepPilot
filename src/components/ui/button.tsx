import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

/*
 * Buttons: a color/surface step on hover and a tiny scale on press,
 * transitioning only transform, background, border, color and opacity.
 * Primary is the amber accent with dark text; secondary is a raised
 * surface with a hairline.
 */
const buttonVariants = cva(
  [
    "group inline-flex items-center justify-center gap-2 whitespace-nowrap font-medium",
    "[transition:transform_var(--dur-press)_var(--ease-out),background-color_var(--dur-hover)_var(--ease-out),border-color_var(--dur-hover)_var(--ease-out),color_var(--dur-hover)_var(--ease-out),opacity_var(--dur-hover)_var(--ease-out)]",
    "disabled:pointer-events-none disabled:opacity-50",
    "active:scale-[0.98]",
  ],
  {
    variants: {
      variant: {
        primary:
          "bg-primary text-on-primary hover:bg-primary-hover active:bg-primary-pressed",
        secondary:
          "bg-surface-container-high text-fg border border-outline-subtle hover:border-outline hover:bg-surface-container-highest",
        ghost: "text-fg-variant hover:text-fg hover:bg-surface-container-high",
        danger: "bg-danger/15 text-danger border border-danger/25 hover:bg-danger/25",
        outline:
          "border border-outline-subtle text-fg hover:bg-surface-container",
      },
      size: {
        sm: "h-8 px-3 text-[13px] rounded-[8px]",
        md: "h-9 px-4 text-[14px] rounded-[8px]",
        lg: "h-11 px-5 text-[15px] rounded-[10px]",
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
