import type { LastRun, ToolStatus } from "../api/dashboard";
import { kstStamp } from "../lib/format";
import { Card } from "./ui/Card";

const RESULT: Record<LastRun["status"], string> = { ok: "성공", failed: "실패", running: "진행 중" };

function stamp(ms: number) {
  const { day, time } = kstStamp(ms);
  return `${day} ${time}`;
}

function Row({ title, state }: { title: string; state: ToolStatus }) {
  const run = state.last_run;
  return (
    <div className="min-w-0">
      <h4 className="text-sm font-semibold">{title}</h4>
      <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
        <dt className="text-gray-500 dark:text-gray-400">기준 시각</dt>
        <dd className="num">{state.at === null ? "-" : stamp(state.at)}</dd>
        <dt className="text-gray-500 dark:text-gray-400">마지막 회차</dt>
        <dd>
          {run ? (
            <>
              {RESULT[run.status]} · <span className="num">{stamp(run.started_at)}</span>
              {run.status === "failed" && run.error ? ` · ${run.error}` : ""}
            </>
          ) : (
            "회차 없음"
          )}
        </dd>
      </dl>
      {state.stale ? <p className="mt-1 text-xs text-yellow-700 dark:text-yellow-300">{state.stale}</p> : null}
    </div>
  );
}

export function CollectPanel({ states }: { states: { J: ToolStatus; S: ToolStatus } | null }) {
  return (
    <Card role="region" aria-label="수집 상태">
      <h3 className="text-sm font-medium text-gray-600 dark:text-gray-300">수집 상태</h3>
      {states ? (
        <div className="mt-3 grid gap-4 sm:grid-cols-2">
          <Row title="Jira" state={states.J} />
          <Row title="Smartsheet" state={states.S} />
        </div>
      ) : (
        <p className="mt-3 text-sm text-gray-400">불러오는 중</p>
      )}
    </Card>
  );
}
