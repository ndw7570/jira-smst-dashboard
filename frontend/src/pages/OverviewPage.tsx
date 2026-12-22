import { useDashboard, useToolStates, type Dashboard } from "../api/dashboard";
import { CollectStrip } from "../components/CollectPanel";
import { ErrorBox } from "../components/ErrorBox";
import { LoginSection } from "../logins/LoginSection";
import { usePeriod } from "../period/usePeriod";
import { OverviewBody } from "./overview/OverviewBody";

function reasonOf(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

function Body({ data }: { data: Dashboard }) {
  if (data.J.error && data.S.error) return <ErrorBox reason="두 도구 모두 조회 실패" />;
  return <OverviewBody data={data} withDetail />;
}

export function OverviewPage() {
  const { from, to } = usePeriod();
  const period = { from, to };
  const dashboard = useDashboard(period);
  const states = useToolStates(period);
  const data = dashboard.data;
  const refetchError = dashboard.isError ? dashboard.error : null;

  return (
    <section className="flex min-w-0 flex-col gap-4">
      <h2 className="text-xl font-semibold">개요</h2>
      {data === undefined && dashboard.isError ? <ErrorBox reason={reasonOf(dashboard.error)} /> : null}
      {data !== undefined && refetchError !== null ? (
        <div role="alert" className="rounded-lg border border-warn/40 bg-warn-soft px-4 py-3 text-sm text-warn-ink">
          데이터를 불러오지 못했습니다. {reasonOf(refetchError)} 기존 화면 유지
        </div>
      ) : null}
      {data === undefined && !dashboard.isError ? <p className="text-sm text-ink-3">불러오는 중</p> : null}
      {data ? <Body data={data} /> : null}
      <LoginSection />
      <CollectStrip states={states} />
    </section>
  );
}
