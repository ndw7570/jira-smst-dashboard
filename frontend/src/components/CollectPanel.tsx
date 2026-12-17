import type { LastRun, ToolStatus } from "../api/dashboard";
import { formatStamp } from "../view/format";
import styles from "./CollectPanel.module.css";

const RESULT: Record<LastRun["status"], string> = { ok: "성공", failed: "실패", running: "진행 중" };

function Row({ title, state }: { title: string; state: ToolStatus }) {
  const run = state.last_run;
  return (
    <div className={styles.row}>
      <h4>{title}</h4>
      <dl>
        <dt>기준 시각</dt>
        <dd>{state.at === null ? "-" : formatStamp(state.at)}</dd>
        <dt>마지막 회차</dt>
        <dd>
          {run ? (
            <>
              {RESULT[run.status]} · {formatStamp(run.started_at)}
              {run.status === "failed" && run.error ? ` · ${run.error}` : ""}
            </>
          ) : (
            "회차 없음"
          )}
        </dd>
      </dl>
      {state.stale ? <p className={styles.stale}>{state.stale}</p> : null}
    </div>
  );
}

export function CollectPanel({ states }: { states: { J: ToolStatus; S: ToolStatus } | null }) {
  return (
    <section className={styles.panel} aria-label="수집 상태">
      <h3>수집 상태</h3>
      {states ? (
        <div className={styles.rows}>
          <Row title="Jira" state={states.J} />
          <Row title="Smartsheet" state={states.S} />
        </div>
      ) : (
        <p className={styles.placeholder}>불러오는 중</p>
      )}
    </section>
  );
}
