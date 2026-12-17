import { Criteria } from "../components/Criteria";
import styles from "./OverviewPage.module.css";

export function CriteriaPage() {
  return (
    <div className={styles.page}>
      <div className={styles.head}>
        <h2>판단 기준 · 데이터 출처</h2>
      </div>
      <Criteria />
    </div>
  );
}
