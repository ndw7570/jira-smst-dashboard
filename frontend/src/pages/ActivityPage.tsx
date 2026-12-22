import { useDashboard, type Dashboard } from "../api/dashboard";
import { ErrorBox } from "../components/ErrorBox";
import { usePeriod } from "../period/usePeriod";
import { DailyBars } from "./activity/DailyBars";
import { JiraRiskTable } from "./activity/JiraRiskTable";
import { QuietList } from "./activity/QuietList";
import { RiskTable } from "./activity/RiskTable";
import { TopBars } from "./activity/TopBars";
import { TOOL_KEYS } from "./overview/tools";

function reasonOf(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

function Body({ data }: { data: Dashboard }) {
  if (data.J.error && data.S.error) return <ErrorBox reason="두 도구 모두 조회 실패" />;
  const errors = { jira: data.J.error, smartsheet: data.S.error };
  return (
    <>
      <div className="grid gap-4 lg:grid-cols-2">
        {TOOL_KEYS.map((tool) => (
          <TopBars key={tool} tool={tool} top={data.tools[tool]?.top ?? null} error={errors[tool]} />
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        {TOOL_KEYS.map((tool) => (
          <DailyBars key={tool} tool={tool} daily={data.tools[tool]?.daily ?? null} error={errors[tool]} />
        ))}
      </div>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        {TOOL_KEYS.map((tool) => (
          <QuietList key={tool} tool={tool} quiet={data.tools[tool]?.quiet ?? null} error={errors[tool]} />
        ))}
      </div>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <JiraRiskTable
          risk={data.risk_jira}
          total={data.risk_jira_total}
          toolMissing={data.tools.jira === null}
          error={data.J.error}
        />
        <RiskTable risk={data.risk} toolMissing={data.tools.smartsheet === null} error={data.S.error} today={data.today} />
      </div>
    </>
  );
}

export function ActivityPage() {
  const { from, to } = usePeriod();
  const dashboard = useDashboard({ from, to });
  const data = dashboard.data;
  return (
    <section className="flex min-w-0 flex-col gap-4">
      <h2 className="text-xl font-semibold">활용 현황</h2>
      {data === undefined && dashboard.isError ? <ErrorBox reason={reasonOf(dashboard.error)} /> : null}
      {data !== undefined && dashboard.isError ? (
        <div role="alert" className="rounded-lg border border-warn/40 bg-warn-soft px-4 py-3 text-sm text-warn-ink">
          데이터를 불러오지 못했습니다. {reasonOf(dashboard.error)} 기존 화면 유지
        </div>
      ) : null}
      {data === undefined && !dashboard.isError ? <p className="text-sm text-ink-3">불러오는 중</p> : null}
      {data ? <Body data={data} /> : null}
    </section>
  );
}
