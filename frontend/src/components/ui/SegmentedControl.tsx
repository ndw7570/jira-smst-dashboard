import { forwardRef, type ComponentPropsWithoutRef } from "react";
import { cx, focusRing } from "../../lib/cx";

type SegmentedControlProps = ComponentPropsWithoutRef<"div">;

const SegmentedControl = forwardRef<HTMLDivElement, SegmentedControlProps>(({ className, ...props }, forwardedRef) => (
  <div
    ref={forwardedRef}
    className={cx("inline-flex items-center justify-center rounded-lg p-0.5", "bg-gray-100 dark:bg-gray-800", className)}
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
        "text-gray-600 hover:text-gray-900 dark:text-gray-400 dark:hover:text-gray-100",
        pressed
          ? "bg-white text-gray-900 shadow-xs ring-gray-200 dark:bg-gray-950 dark:text-gray-50 dark:ring-gray-700"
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
