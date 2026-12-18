import { useDashboard, useStatus, useToolStates, type Dashboard } from "../api/dashboard";
import { CollectPanel } from "../components/CollectPanel";
import { ErrorBox } from "../components/ErrorBox";
import { usePeriod } from "../period/usePeriod";
import { AccountCard } from "./overview/AccountCard";
import { ItemsCard } from "./overview/ItemsCard";
import { LevelTable } from "./overview/LevelTable";
import { NoticeLine } from "./overview/NoticeLine";
import { ReclaimCard } from "./overview/ReclaimCard";
import { ReclaimDetail } from "./overview/ReclaimDetail";
import { TreemapCard } from "./overview/TreemapCard";

function reasonOf(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

function Body({ data }: { data: Dashboard }) {
  const { tools } = data;
  if (data.J.error && data.S.error) return <ErrorBox reason="두 도구 모두 조회 실패" />;
  return (
    <>
      <NoticeLine tools={tools} from={data.period.from} />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <AccountCard tool="jira" data={tools.jira} error={data.J.error} />
        <AccountCard tool="smartsheet" data={tools.smartsheet} error={data.S.error} />
        <ReclaimCard total={data.reclaim_total} tools={tools} />
        <ItemsCard tools={tools} />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <TreemapCard tool="jira" data={tools.jira} error={data.J.error} />
        <TreemapCard tool="smartsheet" data={tools.smartsheet} error={data.S.error} />
      </div>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <LevelTable tools={tools} />
        <ReclaimDetail data={data} />
      </div>
    </>
  );
}

export function OverviewPage() {
  const { from, to } = usePeriod();
  const period = { from, to };
  const dashboard = useDashboard(period);
  const status = useStatus();
  const states = useToolStates(period);
  const data = dashboard.data;
  const refetchError = dashboard.isError ? dashboard.error : status.isError ? status.error : null;

  return (
    <section className="flex min-w-0 flex-col gap-4">
      <h2 className="text-xl font-semibold">개요</h2>
      {data === undefined && dashboard.isError ? <ErrorBox reason={reasonOf(dashboard.error)} /> : null}
      {data !== undefined && refetchError !== null ? (
        <div role="alert" className="rounded-lg bg-yellow-50 px-4 py-3 text-sm dark:bg-yellow-400/10">
          데이터를 불러오지 못했습니다. {reasonOf(refetchError)} 기존 화면을 유지합니다.
        </div>
      ) : null}
      {data === undefined && !dashboard.isError ? <p className="text-sm text-gray-400">불러오는 중</p> : null}
      {data ? <Body data={data} /> : null}
      <CollectPanel states={states} />
    </section>
  );
}
