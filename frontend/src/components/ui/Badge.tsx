import { forwardRef, type ComponentPropsWithoutRef } from "react";
import { tv, type VariantProps } from "tailwind-variants";
import { cx } from "../../lib/cx";

const badgeVariants = tv({
  base: "inline-flex items-center gap-x-1 whitespace-nowrap rounded-md px-1.5 py-0.5 text-xs font-semibold",
  variants: {
    variant: {
      neutral: "bg-surface-2 text-ink-2",
      success: "bg-ok-soft text-ok-ink",
      error: "bg-bad-soft text-bad-ink",
      warning: "bg-warn-soft text-warn-ink",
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
