import { useCallback } from "react";
import type { NameValue } from "../../api/dashboard";
import { Card } from "../../components/ui/Card";
import { ErrorBox } from "../../components/ErrorBox";
import type { Theme } from "../../theme";
import { ToolDot } from "../overview/ToolDot";
import { TOOL_NAME, type ToolKey } from "../overview/tools";
import { topOption } from "./barOptions";
import { ChartBox } from "./ChartBox";

const UNIT_WORD: Record<ToolKey, string> = {
  jira: "스페이스",
  smartsheet: "시트",
};

interface TopBarsProps {
  tool: ToolKey;
  top: NameValue[] | null;
  error: string | null;
}

export function TopBars({ tool, top, error }: TopBarsProps) {
  const title = `${TOOL_NAME[tool]} ${UNIT_WORD[tool]}별 활동 (상위 10)`;
  const build = useCallback((theme: Theme) => topOption(tool, top ?? [], theme), [tool, top]);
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
        <ChartBox label={`${title} 그림`} build={build} height="h-80" />
      )}
    </Card>
  );
}
