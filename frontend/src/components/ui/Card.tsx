import { forwardRef, type ComponentPropsWithoutRef } from "react";
import { cx } from "../../lib/cx";

type CardProps = ComponentPropsWithoutRef<"div">;

const Card = forwardRef<HTMLDivElement, CardProps>(({ className, ...props }, forwardedRef) => (
  <div
    ref={forwardedRef}
    className={cx(
      "relative w-full rounded-xl border p-5 text-left shadow-xs",
      "bg-surface",
      "border-line",
      className,
    )}
    {...props}
  />
));

Card.displayName = "Card";

export { Card, type CardProps };
