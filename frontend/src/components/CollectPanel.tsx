import { useEffect, useRef, useState } from "react";
import {
  DOT_TAG,
  postCollectFull,
  referenceTime,
  toolDotState,
  useToolStates,
  type LastRun,
  type ToolStatus,
} from "../api/dashboard";
import { ApiError } from "../api/envelope";
import { useIsSystemAdmin } from "../auth/useMe";
import { cx, focusRing } from "../lib/cx";
import { kstStamp, shortStamp } from "../lib/format";
import { TOOL_KEYS, TOOL_NAME, type ToolKey } from "../pages/overview/tools";
import { PanelBody, PanelHead, Section } from "../unit/panelParts";
import type { ContentProps } from "../unit/SidePanel";
import { useOpenPanel, type CollectTarget } from "../unit/unitPanelContext";
import { StatusDot } from "./StatusDot";
import { Button } from "./ui/Button";

const ACCEPTED = "요청됨, 20초 안에 시작";

const RESULT: Record<LastRun["status"], string> = { ok: "성공", failed: "실패", running: "진행 중" };

const STATE_KEY: Record<ToolKey, "J" | "S"> = { jira: "J", smartsheet: "S" };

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
        <dt className="text-ink-3">기준 시각</dt>
        <dd className="num">{state.at === null ? "-" : stamp(state.at)}</dd>
        <dt className="text-ink-3">마지막 수집</dt>
        <dd>
          {run ? (
            <>
              {RESULT[run.status]} <span className="num">{stamp(run.started_at)}</span>
              {run.status === "failed" && run.error ? `, ${run.error}` : ""}
            </>
          ) : (
            "기록 없음"
          )}
        </dd>
      </dl>
      {state.fill_error ? (
        <p className="mt-1 text-xs text-ink-2">
          활동 채우기 실패 <span className="num">{shortStamp(state.fill_error.at)}</span>, {state.fill_error.error}
        </p>
      ) : null}
      {state.stale ? <p className="mt-1 text-xs text-warn-ink">{state.stale}</p> : null}
    </div>
  );
}

function reasonOf(error: unknown) {
  return error instanceof ApiError ? error.message : "요청하지 못했습니다";
}

function CollectButtons({ onMessage }: { onMessage: (text: string) => void }) {
  const [sending, setSending] = useState(false);
  const [locked, setLocked] = useState<Record<ToolKey, boolean>>({ jira: false, smartsheet: false });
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
    <ul className="flex flex-wrap gap-2">
      {TOOL_KEYS.map((tool) => (
        <li key={tool}>
          <Button disabled={sending || locked[tool]} onClick={() => void request(tool)}>
            {TOOL_NAME[tool]} 전체 수집 다시 시도
          </Button>
        </li>
      ))}
    </ul>
  );
}

export function CollectContent({ period, titleId }: ContentProps<CollectTarget>) {
  const states = useToolStates(period);
  const systemAdmin = useIsSystemAdmin();
  const [message, setMessage] = useState<string | null>(null);
  const at = referenceTime(states);
  return (
    <>
      <PanelHead titleId={titleId} title="수집 상태" subtitle={`기준 ${at === null ? "-" : shortStamp(at)}`} back={null} />
      <PanelBody>
        {states ? (
          <div className="flex flex-col gap-4">
            <Row title="Jira" state={states.J} />
            <Row title="Smartsheet" state={states.S} />
          </div>
        ) : (
          <p className="text-sm text-ink-3">불러오는 중</p>
        )}
        {systemAdmin ? (
          <Section title="전체 수집">
            <CollectButtons onMessage={setMessage} />
            {message ? (
              <p role="status" className="mt-2 text-xs text-ink-2">
                {message}
              </p>
            ) : null}
          </Section>
        ) : null}
      </PanelBody>
    </>
  );
}

function StripItem({ tool, state }: { tool: ToolKey; state: ToolStatus }) {
  const dot = toolDotState(state);
  return (
    <span className="flex items-center gap-2">
      <StatusDot state={dot} />
      <span>
        <b className="font-medium text-ink">{TOOL_NAME[tool]}</b> {DOT_TAG[dot]}{" "}
        <span className="num">{state.at === null ? "-" : kstStamp(state.at).time}</span>
      </span>
    </span>
  );
}

export function CollectStrip({ states }: { states: { J: ToolStatus; S: ToolStatus } | null }) {
  const openPanel = useOpenPanel();
  return (
    <section aria-label="수집 상태">
      <button
        type="button"
        aria-haspopup="dialog"
        disabled={states === null}
        onClick={(event) => openPanel({ kind: "collect" }, event.currentTarget)}
        className={cx(
          "flex w-full flex-wrap items-center gap-x-6 gap-y-1 rounded-lg border border-line bg-surface px-4 py-2 text-left text-sm text-ink-2 hover:bg-surface-2",
          focusRing,
        )}
      >
        {states ? (
          TOOL_KEYS.map((tool) => <StripItem key={tool} tool={tool} state={states[STATE_KEY[tool]]} />)
        ) : (
          <span className="text-ink-3">불러오는 중</span>
        )}
      </button>
    </section>
  );
}
