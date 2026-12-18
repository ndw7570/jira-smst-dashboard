import type { Tool } from "../../api/dashboard";
import { ErrorBox } from "../../components/ErrorBox";
import { Badge } from "../../components/ui/Badge";
import { Card } from "../../components/ui/Card";
import { CategoryBar } from "../../components/ui/CategoryBar";
import { fmtNum, pctHalfUp } from "../../format";
import { ToolDot } from "./ToolDot";
import { TOOL_NAME, type ToolKey } from "./tools";

interface AccountCardProps {
  tool: ToolKey;
  data: Tool | null;
  error: string | null;
}

export function AccountCard({ tool, data, error }: AccountCardProps) {
  const title = `${TOOL_NAME[tool]} 계정`;
  return (
    <Card role="region" aria-label={title}>
      <h3 className="flex items-center gap-2 text-sm font-medium text-gray-600 dark:text-gray-300">
        <ToolDot tool={tool} />
        {title}
      </h3>
      {data ? (
        <>
          <div className="mt-2 flex flex-wrap items-end gap-x-3 gap-y-1">
            <span className="num text-4xl font-semibold tracking-tight">{fmtNum(data.accounts)}</span>
            <span className="pb-1 text-sm text-gray-500 dark:text-gray-400">중 미사용</span>
            <span className="num pb-0.5 text-2xl font-semibold">{fmtNum(data.unused)}</span>
            <Badge variant="error" className="mb-1.5">
              {pctHalfUp(data.unused, data.accounts)}%
            </Badge>
          </div>
          <CategoryBar
            className="mt-3"
            values={[data.used, data.unused]}
            colors={["bg-act", "bg-idle"]}
            label={`사용 ${data.used}명, 미사용 ${data.unused}명`}
          />
          <div className="mt-1.5 flex justify-between text-xs text-gray-500 dark:text-gray-400">
            <span>
              <span className="text-act">●</span> 사용 <b className="num text-gray-900 dark:text-gray-50">{fmtNum(data.used)}</b>
            </span>
            <span>
              <span className="text-idle">○</span> 미사용{" "}
              <b className="num text-gray-900 dark:text-gray-50">{fmtNum(data.unused)}</b>
            </span>
          </div>
          {data.outsiders > 0 ? (
            <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">
              목록 밖 활동 <b className="num text-gray-900 dark:text-gray-50">{fmtNum(data.outsiders)}</b>명
            </p>
          ) : null}
        </>
      ) : (
        <div className="mt-3">
          <ErrorBox reason={error ?? ""} />
        </div>
      )}
    </Card>
  );
}
