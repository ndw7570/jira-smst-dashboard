import { forwardRef, type ComponentPropsWithoutRef } from "react";
import { cx } from "../../lib/cx";

type CardProps = ComponentPropsWithoutRef<"div">;

const Card = forwardRef<HTMLDivElement, CardProps>(({ className, ...props }, forwardedRef) => (
  <div
    ref={forwardedRef}
    className={cx(
      "relative w-full rounded-xl border p-5 text-left shadow-xs",
      "bg-white dark:bg-gray-900",
      "border-gray-200 dark:border-gray-800",
      className,
    )}
    {...props}
  />
));

Card.displayName = "Card";

export { Card, type CardProps };
