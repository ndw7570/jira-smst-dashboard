import type { Tool } from "../../api/dashboard";
import { Card } from "../../components/ui/Card";
import { fmtNum } from "../../format";
import { cx } from "../../lib/cx";
import { TOOL_NAME, type ToolKey } from "./tools";

interface ItemsCardProps {
  tools: Record<ToolKey, Tool | null>;
}

const ROW_LABEL: Record<ToolKey, string> = { jira: "티켓", smartsheet: "행" };

function BarRow({ tool, value, max }: { tool: ToolKey; value: number | null; max: number }) {
  const width = value === null || max === 0 ? 0 : (value / max) * 100;
  return (
    <div className="flex items-center gap-3">
      <span className="w-10 shrink-0 text-xs text-gray-500 dark:text-gray-400">{ROW_LABEL[tool]}</span>
      <div
        role="img"
        aria-label={`${ROW_LABEL[tool]} ${fmtNum(value)}`}
        className="h-6 min-w-0 flex-1 rounded-md bg-gray-50 dark:bg-gray-800"
      >
        {value === null ? null : (
          <div
            className={cx(
              "flex h-6 items-center overflow-hidden rounded-md px-2 text-xs font-medium whitespace-nowrap text-white",
              tool === "jira" ? "bg-jira" : "bg-ss",
            )}
            style={{ width: `${width}%` }}
          >
            {TOOL_NAME[tool]}
          </div>
        )}
      </div>
      <span className="num w-14 text-right text-sm font-semibold">{fmtNum(value)}</span>
    </div>
  );
}

export function ItemsCard({ tools }: ItemsCardProps) {
  const jira = tools.jira?.items ?? null;
  const smartsheet = tools.smartsheet?.items ?? null;
  const max = Math.max(jira ?? 0, smartsheet ?? 0);
  return (
    <Card role="region" aria-label="활동 건수">
      <div className="flex items-center justify-between gap-2 text-sm font-medium text-gray-600 dark:text-gray-300">
        <h3>활동 건수</h3>
        <span className="text-xs font-normal text-gray-400">
          1인당 <b className="num text-gray-700 dark:text-gray-200">{fmtNum(tools.jira?.per_person ?? null)}</b> :{" "}
          <b className="num text-gray-700 dark:text-gray-200">{fmtNum(tools.smartsheet?.per_person ?? null)}</b>
        </span>
      </div>
      <div className="mt-4 space-y-2">
        <BarRow tool="jira" value={jira} max={max} />
        <BarRow tool="smartsheet" value={smartsheet} max={max} />
      </div>
    </Card>
  );
}
