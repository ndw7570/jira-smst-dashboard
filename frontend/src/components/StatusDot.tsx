import type { DotState } from "../api/dashboard";
import { cx } from "../lib/cx";

const DOT_COLOR: Record<DotState, string> = {
  idle: "bg-gray-300 dark:bg-gray-600",
  ok: "bg-act",
  stale: "bg-yellow-500",
  error: "bg-idle",
};

export function StatusDot({ state }: { state: DotState }) {
  return (
    <span
      className={cx("inline-block size-2 shrink-0 rounded-full", DOT_COLOR[state])}
      data-state={state}
      data-testid="status-dot"
      aria-hidden="true"
    />
  );
}
