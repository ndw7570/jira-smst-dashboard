import { cx } from "../../lib/cx";

export interface LegendItem {
  label: string;
  swatch?: string;
}

export function Legend({ items, className }: { items: LegendItem[]; className?: string }) {
  return (
    <span className={cx("flex flex-wrap items-center gap-3 text-xs text-gray-500 dark:text-gray-400", className)}>
      {items.map((item) => (
        <span key={item.label} className="flex items-center gap-1">
          {item.swatch ? <i aria-hidden="true" className={cx("block h-2 w-3 rounded-sm", item.swatch)} /> : null}
          {item.label}
        </span>
      ))}
    </span>
  );
}
