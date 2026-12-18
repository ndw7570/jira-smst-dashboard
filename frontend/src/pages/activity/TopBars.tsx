import type { TopUnit } from "../../api/dashboard";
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

const BAR_COLOR: Record<ToolKey, string> = { jira: "bg-jira", smartsheet: "bg-ss" };

function Bars({ tool, top }: { tool: ToolKey; top: TopUnit[] }) {
  const openUnit = useOpenUnit();
  const max = Math.max(...top.map((item) => item.value));
  return (
    <ul className="mt-3 flex flex-col gap-1">
      {top.map((item) => (
        <li key={item.id}>
          <button
            type="button"
            title={item.name}
            aria-haspopup="dialog"
            className={cx(
              "grid w-full grid-cols-[minmax(0,9rem)_minmax(0,1fr)_3.5rem] items-center gap-2 rounded px-1 py-1 text-left text-sm",
              "cursor-pointer hover:bg-gray-100 dark:hover:bg-gray-800",
              focusRing,
            )}
            onClick={(event) => openUnit({ id: item.id, name: item.name }, event.currentTarget)}
          >
            <span className="truncate">{item.name}</span>
            <span aria-hidden="true" className="h-3">
              <i
                className={cx("block h-3 rounded-r", BAR_COLOR[tool])}
                style={{ width: `${max === 0 ? 0 : (item.value / max) * 100}%` }}
              />
            </span>
            <span className="num text-right">{fmtNum(item.value)}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

interface TopBarsProps {
  tool: ToolKey;
  top: TopUnit[] | null;
  error: string | null;
}

export function TopBars({ tool, top, error }: TopBarsProps) {
  const title = `${TOOL_NAME[tool]} ${UNIT_WORD[tool]}별 활동 (상위 10)`;
  return (
    <Card role="region" aria-label={title}>
      <h3 className="flex items-center gap-2 font-semibold">
        <ToolDot tool={tool} />
        {title}
      </h3>
      {top === null ? (
        <div className="mt-3">
          <ErrorBox reason={error ?? ""} />
        </div>
      ) : top.length === 0 ? (
        <p className="mt-3 py-10 text-center text-sm text-gray-400">해당 데이터 없음</p>
      ) : (
        <Bars tool={tool} top={top} />
      )}
    </Card>
  );
}
