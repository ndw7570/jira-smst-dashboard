import { forwardRef, type ComponentPropsWithoutRef } from "react";
import { cx, focusRing } from "../../lib/cx";

type SegmentedControlProps = ComponentPropsWithoutRef<"div">;

const SegmentedControl = forwardRef<HTMLDivElement, SegmentedControlProps>(({ className, ...props }, forwardedRef) => (
  <div
    ref={forwardedRef}
    className={cx("inline-flex items-center justify-center rounded-lg p-0.5", "bg-surface-2", className)}
    {...props}
  />
));

SegmentedControl.displayName = "SegmentedControl";

interface SegmentedItemProps extends Omit<ComponentPropsWithoutRef<"button">, "aria-pressed"> {
  pressed: boolean;
}

const SegmentedItem = forwardRef<HTMLButtonElement, SegmentedItemProps>(
  ({ className, pressed, ...props }, forwardedRef) => (
    <button
      ref={forwardedRef}
      type="button"
      aria-pressed={pressed}
      className={cx(
        "inline-flex items-center justify-center whitespace-nowrap rounded-md px-3 py-1 text-sm font-medium ring-1 ring-inset transition-all",
        "text-ink-2 hover:text-ink",
        pressed
          ? "bg-surface text-ink shadow-xs ring-line"
          : "ring-transparent",
        focusRing,
        className,
      )}
      {...props}
    />
  ),
);

SegmentedItem.displayName = "SegmentedItem";

export { SegmentedControl, SegmentedItem, type SegmentedItemProps };
