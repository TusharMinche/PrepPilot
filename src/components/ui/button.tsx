import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap font-medium transition-all duration-150 disabled:pointer-events-none disabled:opacity-50 active:scale-[0.98]",
  {
    variants: {
      variant: {
        primary:
          "bg-primary text-on-primary hover:bg-primary-hover active:bg-primary-pressed shadow-sm",
        secondary:
          "bg-surface-container text-fg border border-outline-subtle hover:bg-surface-high hover:border-outline",
        ghost:
          "text-fg-variant hover:text-fg hover:bg-surface-container/60",
        danger:
          "bg-danger text-white hover:opacity-90",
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
