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
      primary: [
        "border-transparent",
        "text-white dark:text-white",
        "bg-jira hover:bg-jira-3 dark:hover:bg-jira-1",
        "disabled:opacity-50",
      ],
      secondary: [
        "border-gray-300 dark:border-gray-700",
        "text-gray-900 dark:text-gray-50",
        "bg-white dark:bg-gray-950",
        "hover:bg-gray-50 dark:hover:bg-gray-900/60",
        "disabled:text-gray-400 dark:disabled:text-gray-600",
      ],
      ghost: [
        "shadow-none",
        "border-transparent",
        "text-gray-700 dark:text-gray-200",
        "bg-transparent hover:bg-gray-100 dark:hover:bg-gray-800/80",
        "disabled:text-gray-400 dark:disabled:text-gray-600",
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
