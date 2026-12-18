import { forwardRef, type HTMLAttributes } from "react";
import { cx } from "../../lib/cx";

interface CategoryBarProps extends HTMLAttributes<HTMLDivElement> {
  values: number[];
  colors: string[];
  label: string;
}

const CategoryBar = forwardRef<HTMLDivElement, CategoryBarProps>(
  ({ values, colors, label, className, ...props }, forwardedRef) => {
    const total = values.reduce((sum, value) => sum + value, 0);
    return (
      <div
        ref={forwardedRef}
        role="img"
        aria-label={label}
        className={cx("flex h-2 w-full items-center", className)}
        {...props}
      >
        <div className="flex h-full flex-1 items-center gap-0.5 overflow-hidden rounded-full bg-gray-100 dark:bg-gray-800">
          {values.map((value, index) => (
            <div
              key={`item-${index}`}
              className={cx("h-full", colors[index], value === 0 && "hidden")}
              style={{ width: `${total === 0 ? 0 : (value / total) * 100}%` }}
            />
          ))}
        </div>
      </div>
    );
  },
);

CategoryBar.displayName = "CategoryBar";

export { CategoryBar, type CategoryBarProps };
