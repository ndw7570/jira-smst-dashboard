import { cx } from "../../lib/cx";
import type { ToolKey } from "./tools";

export function ToolDot({ tool }: { tool: ToolKey }) {
  return (
    <span
      aria-hidden="true"
      className={cx("inline-block size-2.5 shrink-0 rounded-sm", tool === "jira" ? "bg-jira" : "bg-ss")}
    />
  );
}
