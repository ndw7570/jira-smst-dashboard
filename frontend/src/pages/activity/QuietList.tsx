import type { QuietUnit } from "../../api/dashboard";
import { Card } from "../../components/ui/Card";
import { ErrorBox } from "../../components/ErrorBox";
import { fmtNum } from "../../format";
import { cx, focusRing } from "../../lib/cx";
import { useOpenUnit } from "../../unit/unitPanelContext";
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
  const openUnit = useOpenUnit();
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
            <li key={unit.id}>
              <button
                type="button"
                aria-haspopup="dialog"
                className={cx(
                  "flex w-full cursor-pointer items-baseline justify-between gap-3 rounded px-1 py-1.5 text-left",
                  "hover:bg-gray-50 dark:hover:bg-gray-800/60",
                  focusRing,
                  "-outline-offset-2",
                )}
                onClick={(event) => openUnit({ id: unit.id, name: unit.name }, event.currentTarget)}
              >
                <span className="min-w-0 truncate" title={unit.name}>
                  {unit.name}
                </span>
                <span className="num shrink-0 text-xs text-gray-500 dark:text-gray-400">
                  {unit.last_day === null ? "기록 없음" : `마지막 활동 ${unit.last_day}`}
                  <span aria-hidden="true" className="ml-2 text-gray-400">
                    ›
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
