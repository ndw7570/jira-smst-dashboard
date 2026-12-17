import { useDashboard, useToolStates } from "../api/dashboard";
import { CollectPanel } from "../components/CollectPanel";
import { ErrorBox } from "../components/ErrorBox";
import { Legend } from "../components/Legend";
import { ToolCard } from "../components/ToolCard";
import { cardStats } from "../view/cards";
import { dk } from "../view/format";
import styles from "./OverviewPage.module.css";

function reasonOf(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

export function OverviewPage() {
  const dashboard = useDashboard();
  const states = useToolStates();
  const data = dashboard.data;
  const firstLoadFailed = data === undefined && dashboard.isError;
  const staleNotices = data ? [data.J.stale, data.S.stale].filter((text): text is string => Boolean(text)) : [];

  return (
    <div className={styles.page}>
      <div className={styles.head}>
        <h2>개요</h2>
        <p>도구별 사용률 - 대상 인원 대비 · 활동 기준</p>
      </div>
      {data ? (
        <p className={styles.period}>
          조회 기간{" "}
          <b>
            {dk(data.R.T30)} ~ {dk(data.R.now)}
          </b>{" "}
          (최근 30일) · 활성 판단{" "}
          <b>
            {dk(data.R.T7)} ~ {dk(data.R.now)}
          </b>{" "}
          (최근 7일)
        </p>
      ) : null}
      <Legend />
      {firstLoadFailed ? <ErrorBox reason={reasonOf(dashboard.error)} /> : null}
      {data && dashboard.isError ? (
        <div className={styles.notice} role="alert">
          데이터를 불러오지 못했습니다. {reasonOf(dashboard.error)} 기존 화면을 유지합니다.
        </div>
      ) : null}
      {staleNotices.map((text) => (
        <p key={text} className={styles.stale}>
          {text}
        </p>
      ))}
      {firstLoadFailed ? null : (
        <div className={styles.pair}>
          <ToolCard
            tool="jira"
            title="Jira"
            subtitle={data?.site.jira ?? null}
            stats={data ? cardStats(data.R, "jira") : null}
            error={data?.J.error ?? null}
            loaded={data !== undefined}
          />
          <ToolCard
            tool="smartsheet"
            title="Smartsheet"
            subtitle={data?.site.smartsheet ?? null}
            stats={data ? cardStats(data.R, "smartsheet") : null}
            error={data?.S.error ?? null}
            loaded={data !== undefined}
          />
        </div>
      )}
      <CollectPanel states={states} />
    </div>
  );
}
