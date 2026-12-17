import { useDashboard } from "../api/dashboard";
import { ActivitySections } from "../components/ActivitySections";
import { ErrorBox } from "../components/ErrorBox";
import styles from "./OverviewPage.module.css";

function reasonOf(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

export function ActivityPage() {
  const dashboard = useDashboard();
  const data = dashboard.data;
  return (
    <div className={styles.page}>
      <div className={styles.head}>
        <h2>활용 현황</h2>
      </div>
      {data ? (
        <ActivitySections data={data} />
      ) : dashboard.isError ? (
        <ErrorBox reason={reasonOf(dashboard.error)} />
      ) : (
        <p className={styles.period}>불러오는 중</p>
      )}
    </div>
  );
}
