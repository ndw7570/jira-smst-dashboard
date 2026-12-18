import type { QuietUnit } from "../../api/dashboard";
import { Card } from "../../components/ui/Card";
import { ErrorBox } from "../../components/ErrorBox";
import { fmtNum } from "../../format";
import { ToolDot } from "../overview/ToolDot";
import { TOOL_NAME, type ToolKey } from "../overview/tools";

const UNIT_WORD: Record<ToolKey, string> = {
  jira: "스페이스",
  smartsheet: "시트",
};

interface QuietListProps {
  tool: ToolKey;
  quiet: QuietUnit[] | null;
  error: string | null;
}

export function QuietList({ tool, quiet, error }: QuietListProps) {
  const title = `활동 없는 ${UNIT_WORD[tool]} ${quiet === null ? "-" : fmtNum(quiet.length)}`;
  return (
    <Card role="region" aria-label={`${TOOL_NAME[tool]} ${title}`}>
      <h3 className="flex items-center gap-2 font-semibold">
        <ToolDot tool={tool} />
        {title}
      </h3>
      {quiet === null ? (
        <div className="mt-3">
          <ErrorBox reason={error ?? ""} />
        </div>
      ) : quiet.length === 0 ? (
        <p className="mt-3 text-sm text-gray-400">없음</p>
      ) : (
        <ul className="mt-3 max-h-64 divide-y divide-gray-100 overflow-y-auto text-sm dark:divide-gray-800">
          {quiet.map((unit) => (
            <li key={unit.name} className="flex items-baseline justify-between gap-3 py-1.5">
              <span className="min-w-0 truncate" title={unit.name}>
                {unit.name}
              </span>
              <span className="num shrink-0 text-xs text-gray-500 dark:text-gray-400">
                {unit.last_day === null ? "기록 없음" : `마지막 활동 ${unit.last_day}`}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
