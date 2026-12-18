import { useEffect, useRef, useState } from "react";
import { postCollectFull, type LastRun, type ToolStatus } from "../api/dashboard";
import { ApiError } from "../api/envelope";
import { useIsSystemAdmin } from "../auth/useMe";
import { kstStamp, shortStamp } from "../lib/format";
import { TOOL_KEYS, TOOL_NAME, type ToolKey } from "../pages/overview/tools";
import { Card } from "./ui/Card";
import { Popover } from "./ui/Popover";

const ACCEPTED = "요청했습니다. 20초 안에 시작합니다. 결과는 새로고침으로 확인하세요";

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
      {state.fill_error ? (
        <p className="mt-1 text-xs text-gray-600 dark:text-gray-300">
          활동 채우기 실패 <span className="num">{shortStamp(state.fill_error.at)}</span> · {state.fill_error.error}
        </p>
      ) : null}
      {state.stale ? <p className="mt-1 text-xs text-yellow-700 dark:text-yellow-300">{state.stale}</p> : null}
    </div>
  );
}

function reasonOf(error: unknown) {
  return error instanceof ApiError ? error.message : "요청하지 못했습니다. 잠시 뒤 다시 시도하세요";
}

function CollectMenu({ onMessage }: { onMessage: (text: string) => void }) {
  const [open, setOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [locked, setLocked] = useState<Record<ToolKey, boolean>>({ jira: false, smartsheet: false });
  const anchor = useRef<HTMLButtonElement>(null);
  const timers = useRef<number[]>([]);

  useEffect(() => {
    const pending = timers.current;
    return () => pending.forEach((timer) => window.clearTimeout(timer));
  }, []);

  function lock(tool: ToolKey, seconds: number) {
    setLocked((now) => ({ ...now, [tool]: true }));
    timers.current.push(window.setTimeout(() => setLocked((now) => ({ ...now, [tool]: false })), seconds * 1000));
  }

  async function request(tool: ToolKey) {
    setSending(true);
    try {
      await postCollectFull(tool);
      onMessage(ACCEPTED);
    } catch (error) {
      onMessage(reasonOf(error));
      if (error instanceof ApiError && error.status === 429 && error.retryAfter !== null) lock(tool, error.retryAfter);
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="relative">
      <button
        ref={anchor}
        type="button"
        aria-label="수집 관리"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen((now) => !now)}
        className="rounded px-1.5 text-base leading-none text-gray-400 hover:text-gray-600 focus-visible:outline-2 focus-visible:outline-offset-2 dark:text-gray-600 dark:hover:text-gray-400"
      >
        ⋯
      </button>
      {open ? (
        <Popover label="수집 관리 메뉴" anchor={anchor} onClose={() => setOpen(false)} className="min-w-52">
          <ul className="flex flex-col gap-1">
            {TOOL_KEYS.map((tool) => (
              <li key={tool}>
                <button
                  type="button"
                  disabled={sending || locked[tool]}
                  onClick={() => void request(tool)}
                  className="w-full rounded px-2 py-1.5 text-left hover:bg-gray-100 disabled:text-gray-400 disabled:hover:bg-transparent dark:hover:bg-gray-800"
                >
                  {TOOL_NAME[tool]} 전체 수집 다시 시도
                </button>
              </li>
            ))}
          </ul>
        </Popover>
      ) : null}
    </div>
  );
}

export function CollectPanel({ states }: { states: { J: ToolStatus; S: ToolStatus } | null }) {
  const systemAdmin = useIsSystemAdmin();
  const [message, setMessage] = useState<string | null>(null);
  return (
    <Card role="region" aria-label="수집 상태">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-medium text-gray-600 dark:text-gray-300">수집 상태</h3>
        {systemAdmin ? <CollectMenu onMessage={setMessage} /> : null}
      </div>
      {message ? (
        <p role="status" className="mt-2 text-xs text-gray-600 dark:text-gray-300">
          {message}
        </p>
      ) : null}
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
