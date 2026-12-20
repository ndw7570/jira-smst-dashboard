import { forwardRef, type ComponentPropsWithoutRef } from "react";
import { tv, type VariantProps } from "tailwind-variants";
import { cx, focusRing } from "../../lib/cx";

const buttonVariants = tv({
  base: [
    "relative inline-flex min-h-9 items-center justify-center whitespace-nowrap rounded-md border px-3 py-1.5 text-center text-sm font-medium shadow-xs transition-all duration-100 ease-in-out",
    "disabled:pointer-events-none disabled:shadow-none",
    focusRing,
  ],
  variants: {
    variant: {
      primary: ["border-transparent", "bg-accent text-on-accent hover:bg-accent-hover", "disabled:opacity-50"],
      secondary: [
        "border-line-strong",
        "bg-surface text-ink hover:bg-surface-2",
        "disabled:text-ink-faint",
      ],
      ghost: [
        "shadow-none",
        "border-transparent",
        "bg-transparent text-ink-2 hover:bg-surface-2",
        "disabled:text-ink-faint",
      ],
    },
  },
  defaultVariants: { variant: "secondary" },
});

interface ButtonProps extends ComponentPropsWithoutRef<"button">, VariantProps<typeof buttonVariants> {}

const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, type = "button", ...props }, forwardedRef) => (
    <button ref={forwardedRef} type={type} className={cx(buttonVariants({ variant }), className)} {...props} />
  ),
);

Button.displayName = "Button";

export { Button, buttonVariants, type ButtonProps };
