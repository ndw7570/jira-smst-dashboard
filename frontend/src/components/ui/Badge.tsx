import { forwardRef, type ComponentPropsWithoutRef } from "react";
import { tv, type VariantProps } from "tailwind-variants";
import { cx } from "../../lib/cx";

const badgeVariants = tv({
  base: "inline-flex items-center gap-x-1 whitespace-nowrap rounded-md px-1.5 py-0.5 text-xs font-semibold ring-1 ring-inset",
  variants: {
    variant: {
      neutral: ["bg-gray-50 text-gray-700 ring-gray-500/30", "dark:bg-gray-400/10 dark:text-gray-300 dark:ring-gray-400/20"],
      success: [
        "bg-emerald-50 text-emerald-800 ring-emerald-600/30",
        "dark:bg-emerald-400/10 dark:text-emerald-300 dark:ring-emerald-400/20",
      ],
      error: ["bg-red-50 text-red-800 ring-red-600/20", "dark:bg-red-400/10 dark:text-red-300 dark:ring-red-400/20"],
      warning: [
        "bg-yellow-50 text-yellow-900 ring-yellow-600/30",
        "dark:bg-yellow-400/10 dark:text-yellow-300 dark:ring-yellow-400/20",
      ],
    },
  },
  defaultVariants: { variant: "neutral" },
});

interface BadgeProps extends ComponentPropsWithoutRef<"span">, VariantProps<typeof badgeVariants> {}

const Badge = forwardRef<HTMLSpanElement, BadgeProps>(({ className, variant, ...props }, forwardedRef) => (
  <span ref={forwardedRef} className={cx(badgeVariants({ variant }), className)} {...props} />
));

Badge.displayName = "Badge";

export { Badge, badgeVariants, type BadgeProps };
