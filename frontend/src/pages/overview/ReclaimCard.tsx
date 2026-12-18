import type { ReclaimTotal, Tool } from "../../api/dashboard";
import { Card } from "../../components/ui/Card";
import { fmtNum } from "../../format";
import { TOOL_KEYS, TOOL_NAME, type ToolKey } from "./tools";

interface ReclaimCardProps {
  total: ReclaimTotal;
  tools: Record<ToolKey, Tool | null>;
}

function headline(total: ReclaimTotal) {
  if (total.reclaimed === null && total.new === null) return "-";
  return `${fmtNum(total.reclaimed)} / ${fmtNum(total.new)}`;
}

export function ReclaimCard({ total, tools }: ReclaimCardProps) {
  const notes = TOOL_KEYS.flatMap((tool) => {
    const note = tools[tool]?.reclaim.note;
    return note ? [`${TOOL_NAME[tool]}: ${note}`] : [];
  });
  const empty = total.reclaimed === null && total.new === null;
  return (
    <Card role="region" aria-label="계정 회수">
      <div className="flex items-center justify-between gap-2 text-sm font-medium text-gray-600 dark:text-gray-300">
        <h3>계정 회수</h3>
        <span className="text-xs font-normal text-gray-400">직전 같은 기간 대비</span>
      </div>
      <div className="mt-2 flex items-end gap-2">
        <span className={`num text-4xl font-semibold tracking-tight ${empty ? "text-gray-300 dark:text-gray-600" : ""}`}>
          {headline(total)}
        </span>
        <span className="pb-1 text-sm text-gray-500 dark:text-gray-400">회수 / 신규</span>
      </div>
      {notes.map((note) => (
        <p key={note} className="mt-1 text-xs text-gray-500 dark:text-gray-400">
          {note}
        </p>
      ))}
      <p className="mt-3 rounded-lg bg-gray-50 px-3 py-2 text-xs text-gray-500 dark:bg-gray-800 dark:text-gray-400">
        남은 대상 <b className="num text-gray-900 dark:text-gray-50">{fmtNum(total.remaining)}</b>
        {total.remaining === null ? "" : "명"}
      </p>
    </Card>
  );
}
