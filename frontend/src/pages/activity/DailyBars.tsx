import { useCallback } from "react";
import type { DayValue } from "../../api/dashboard";
import { Card } from "../../components/ui/Card";
import { ErrorBox } from "../../components/ErrorBox";
import type { Theme } from "../../theme";
import { ToolDot } from "../overview/ToolDot";
import { TOOL_NAME, type ToolKey } from "../overview/tools";
import { dailyOption } from "./barOptions";
import { ChartBox } from "./ChartBox";

interface DailyBarsProps {
  tool: ToolKey;
  daily: DayValue[] | null;
  error: string | null;
}

export function DailyBars({ tool, daily, error }: DailyBarsProps) {
  const title = `${TOOL_NAME[tool]} 일별 활동`;
  const build = useCallback((theme: Theme) => dailyOption(tool, daily ?? [], theme), [tool, daily]);
  return (
    <Card role="region" aria-label={title}>
      <h3 className="flex items-center gap-2 font-semibold">
        <ToolDot tool={tool} />
        {title}
      </h3>
      {daily === null ? (
        <div className="mt-3">
          <ErrorBox reason={error ?? ""} />
        </div>
      ) : daily.length === 0 ? (
        <p className="mt-3 py-10 text-center text-sm text-gray-400">해당 데이터 없음</p>
      ) : (
        <ChartBox label={`${title} 그림`} build={build} height="h-64" />
      )}
    </Card>
  );
}
