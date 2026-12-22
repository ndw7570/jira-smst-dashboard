import { memo, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { ApiError } from "../api/envelope";
import { tierLabels, type Tier } from "../api/accounts";
import { rangeSearch, useTv, type Tv, type TvLogin } from "../api/tv";
import { AccountsBoard } from "./boards/AccountsBoard";
import { AllView } from "./boards/AllView";
import { EventsBoard } from "./boards/EventsBoard";
import { MoneyBoard } from "./boards/MoneyBoard";
import { PersonsBoard } from "./boards/PersonsBoard";
import { ReclaimBoard } from "./boards/ReclaimBoard";
import { UsageBoard } from "./boards/UsageBoard";
import { kstTime, useNow, useReducedMotion, useStageScale } from "./hooks";
import { BOARD_COUNT, parseTvParams } from "./params";
import { compareText } from "./parts";
import { C, MotionContext, SAFE, STAGE_H, STAGE_W, fadeIn, useMotion } from "./theme";
import "./tv.css";

export const STALE_AFTER_MS = 60_000;
export const HELP_SHOWN_MS = 5_000;

const BOARD_NAMES = ["이용자 현황", "사용량 현황", "변동 현황", "돈", "미사용 현황", "회수 목록"];

function boardName(n: number, tv: Tv | undefined) {
  return n === 4 && tv && tv.money === null ? "계정 정리" : BOARD_NAMES[n - 1];
}

const BOARDS = [AccountsBoard, UsageBoard, EventsBoard, MoneyBoard, PersonsBoard, ReclaimBoard];

const BoardView = memo(function BoardView({ n, tv }: { n: number; tv: Tv }) {
  const motion = useMotion();
  const Board = BOARDS[n - 1];
  return (
    <div data-testid="tv-board" data-board={n} style={{ flex: 1, display: "flex", minHeight: 0, ...fadeIn(motion) }}>
      <Board tv={tv} />
    </div>
  );
});

export const FAIL_ALERT = 3;

function LoginLine({ login }: { login: TvLogin | undefined }) {
  if (login === undefined || login.last === null) return <span data-testid="tv-login" />;
  const { last, fail_today: fails } = login;
  const who = [last.name, tierLabels[last.role as Tier] ?? last.role].filter(Boolean).join(" ");
  return (
    <span data-testid="tv-login" style={{ display: "flex", gap: 28, color: C.ink2 }}>
      <span>
        최근 로그인 <span style={{ fontVariantNumeric: "tabular-nums" }}>{kstTime(last.at, false)}</span> {who}
      </span>
      {fails > 0 ? (
        <span style={{ color: fails >= FAIL_ALERT ? C.badInk : undefined, fontWeight: fails >= FAIL_ALERT ? 700 : undefined }}>
          오늘 로그인 실패 {fails}건
        </span>
      ) : null}
    </span>
  );
}

function Clock() {
  const now = useNow(1000);
  return <span style={{ fontSize: 38, fontWeight: 600, color: C.ink, fontVariantNumeric: "tabular-nums" }}>{kstTime(now, false)}</span>;
}

function useStale(updatedAt: number, hasData: boolean) {
  const now = useNow(1000);
  return hasData && now - updatedAt > STALE_AFTER_MS;
}

function StaleBand({ updatedAt, hasData }: { updatedAt: number; hasData: boolean }) {
  const stale = useStale(updatedAt, hasData);
  if (!stale) return null;
  return (
    <div
      role="alert"
      style={{ position: "absolute", left: 0, right: 0, top: 0, background: C.bad, color: C.ink, fontSize: 30, fontWeight: 700, textAlign: "center", padding: 10, borderRadius: 12, zIndex: 5 }}
    >
      데이터 멈춤, 마지막 갱신 {kstTime(updatedAt, true)} 뒤 60초 넘게 새 데이터를 받지 못했습니다
    </div>
  );
}

function UpdatedAt({ updatedAt, hasData }: { updatedAt: number; hasData: boolean }) {
  const stale = useStale(updatedAt, hasData);
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 10 }}>
      <i style={{ width: 16, height: 16, borderRadius: "50%", display: "inline-block", background: stale ? C.bad : C.ok }} />
      갱신 {hasData ? kstTime(updatedAt, true) : "-"}
    </span>
  );
}

function ModeSwitch({ all, onChange }: { all: boolean; onChange: (all: boolean) => void }) {
  const button = (on: boolean, label: string, value: boolean) => (
    <button
      type="button"
      aria-pressed={on}
      onClick={() => onChange(value)}
      style={{
        all: "unset",
        cursor: "pointer",
        padding: "6px 22px",
        fontSize: 28,
        color: on ? C.page : C.ink3,
        background: on ? C.ink : "transparent",
        fontWeight: on ? 700 : 400,
      }}
    >
      {label}
    </button>
  );
  return (
    <span role="group" aria-label="화면 방식" style={{ display: "inline-flex", border: `2px solid ${C.line}`, borderRadius: 14, overflow: "hidden" }}>
      {button(!all, "순환", false)}
      {button(all, "합본", true)}
    </span>
  );
}

function WebButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={{ all: "unset", cursor: "pointer", padding: "6px 22px", fontSize: 28, color: C.ink3, border: `2px solid ${C.line}`, borderRadius: 14 }}
    >
      웹 화면
    </button>
  );
}

function PauseButton({ paused, onClick }: { paused: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label={paused ? "순환 재생" : "순환 멈춤"}
      onClick={onClick}
      style={{ all: "unset", cursor: "pointer", padding: "6px 22px", fontSize: 28, color: C.ink, border: `2px solid ${C.line}`, borderRadius: 14 }}
    >
      {paused ? "▶" : "❚❚"}
    </button>
  );
}

const SHORTCUTS: [string, string][] = [
  ["A", "순환 ↔ 합본"],
  ["← →", "보드 넘기기"],
  ["스페이스", "멈춤과 재생"],
  ["F", "전체 화면"],
  ["W", "웹 화면"],
  ["?", "단축키 보기"],
];

function ShortcutHelp() {
  return (
    <div
      role="dialog"
      aria-label="단축키"
      style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", zIndex: 6, pointerEvents: "none" }}
    >
      <table style={{ background: C.surface, border: `2px solid ${C.line}`, borderRadius: 20, padding: "28px 44px", fontSize: 36, borderSpacing: "28px 14px" }}>
        <caption style={{ fontSize: 36, fontWeight: 700, color: C.ink, paddingBottom: 12 }}>단축키</caption>
        <tbody>
          {SHORTCUTS.map(([key, text]) => (
            <tr key={key}>
              <td style={{ textAlign: "right" }}>
                <kbd style={{ fontFamily: "inherit", fontSize: 36, fontWeight: 700, color: C.ink, border: `2px solid ${C.line}`, borderRadius: 10, padding: "2px 14px" }}>{key}</kbd>
              </td>
              <td style={{ color: C.ink3 }}>{text}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function useHelp() {
  const [shownAt, setShownAt] = useState<number | null>(null);
  useEffect(() => {
    if (shownAt === null) return;
    const id = setInterval(() => {
      if (Date.now() - shownAt >= HELP_SHOWN_MS) setShownAt(null);
    }, 250);
    return () => clearInterval(id);
  }, [shownAt]);
  const show = useCallback(() => setShownAt(Date.now()), []);
  const hide = useCallback(() => setShownAt(null), []);
  return { shown: shownAt !== null, show, hide };
}

const MODIFIER_KEYS = new Set(["Shift", "Control", "Alt", "Meta"]);

function isHelpKey(event: KeyboardEvent) {
  return event.key === "?" || ((event.key === "/" || event.code === "Slash") && event.shiftKey);
}

function isLetter(event: KeyboardEvent, letter: string) {
  return event.key.toLowerCase() === letter || event.code === `Key${letter.toUpperCase()}`;
}

function Message({ title, lines }: { title: string; lines: string[] }) {
  return (
    <div role="alert" style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 24 }}>
      <h2 style={{ fontSize: 72, margin: 0 }}>{title}</h2>
      {lines.map((line) => (
        <p key={line} style={{ fontSize: 36, color: C.ink3, margin: 0 }}>
          {line}
        </p>
      ))}
    </div>
  );
}

function failure(error: unknown): { title: string; lines: string[] } {
  if (error instanceof ApiError && error.status === 400) {
    return { title: "TV 주소의 기간이 잘못되었습니다", lines: [error.message, "주소의 from, to 를 고쳐 다시 열어 주세요"] };
  }
  if (error instanceof ApiError && error.status === 404) {
    return { title: "찾을 수 없음", lines: ["TV 화면이 꺼져 있거나 없는 주소입니다"] };
  }
  if (error instanceof ApiError && error.status === 403) {
    return { title: "TV 화면은 회사 네트워크에서만 열립니다", lines: ["회사 안 네트워크에 연결된 화면에서 다시 열어 주세요"] };
  }
  const message = error instanceof Error ? error.message : String(error);
  return { title: "데이터를 받지 못했습니다", lines: [message, "20초마다 다시 시도합니다"] };
}

function shutOut(error: unknown) {
  return error instanceof ApiError && (error.status === 403 || error.status === 404);
}

function Stage({ fill, children }: { fill: boolean; children: ReactNode }) {
  const scale = useStageScale(fill);
  return (
    <div data-surface="tv" style={{ position: "fixed", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", background: C.backdrop, overflow: "hidden" }}>
      <div
        data-testid="tv-stage"
        style={{
          width: STAGE_W,
          height: STAGE_H,
          flex: "none",
          position: "relative",
          overflow: "hidden",
          transform: `scale(${scale})`,
          transformOrigin: "center center",
          background: C.page,
          color: C.ink,
          fontSize: 32,
          fontFamily: '"Pretendard Variable", Pretendard, system-ui, sans-serif',
        }}
      >
        <div data-testid="tv-safe" style={{ position: "absolute", inset: SAFE, display: "flex", flexDirection: "column", gap: 24 }}>
          {children}
        </div>
      </div>
    </div>
  );
}

function toggleFullscreen() {
  if (document.fullscreenElement) {
    document.exitFullscreen().catch((error: unknown) => console.error("전체 화면을 끝내지 못했습니다", error));
    return;
  }
  const root = document.documentElement;
  if (typeof root.requestFullscreen !== "function") {
    console.error("이 브라우저는 전체 화면을 지원하지 않습니다");
    return;
  }
  root.requestFullscreen().catch((error: unknown) => console.error("전체 화면으로 바꾸지 못했습니다", error));
}

export function TvPage() {
  const [search] = useSearchParams();
  const params = useMemo(() => parseTvParams(search), [search]);
  const tv = useTv(params.range);
  const reduced = useReducedMotion();
  const navigate = useNavigate();
  const webPath = `/${rangeSearch(params.range)}`;
  const openWeb = useCallback(() => navigate(webPath), [navigate, webPath]);
  const { shown: helpShown, show: showHelp, hide: hideHelp } = useHelp();

  const order = useMemo(
    () => (params.fixed !== null ? Array.from({ length: BOARD_COUNT }, (_, i) => i + 1) : params.boards),
    [params.fixed, params.boards],
  );
  const [pos, setPos] = useState(params.fixed !== null ? params.fixed - 1 : 0);
  const [paused, setPaused] = useState(false);
  const [all, setAll] = useState(params.all);
  const [elapsed, setElapsed] = useState(0);
  const startedAt = useRef(0);
  const elapsedRef = useRef(0);

  useEffect(() => {
    params.warnings.forEach((warning) => console.warn(`TV 주소: ${warning}`));
  }, [params.warnings]);

  const restart = useCallback(() => {
    startedAt.current = Date.now();
    elapsedRef.current = 0;
    setElapsed(0);
  }, []);

  const go = useCallback(
    (delta: number) => {
      if (params.fixed !== null) return;
      setPos((p) => (p + delta + order.length) % order.length);
      restart();
    },
    [params.fixed, order.length, restart],
  );

  const togglePause = useCallback(() => setPaused((value) => !value), []);

  const switchMode = useCallback(
    (next: boolean) => {
      setAll(next);
      restart();
    },
    [restart],
  );

  const rotating = params.fixed === null && !paused && !all;
  useEffect(() => {
    if (!rotating) return;
    startedAt.current = Date.now() - elapsedRef.current;
    const id = setInterval(() => {
      const spent = Date.now() - startedAt.current;
      if (spent >= params.intervalMs) {
        setPos((p) => (p + 1) % order.length);
        startedAt.current = Date.now();
        elapsedRef.current = 0;
        setElapsed(0);
      } else {
        elapsedRef.current = spent;
        setElapsed(spent);
      }
    }, 250);
    return () => clearInterval(id);
  }, [rotating, params.intervalMs, order.length]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (helpShown) {
        if (!MODIFIER_KEYS.has(event.key)) {
          event.preventDefault();
          hideHelp();
        }
        return;
      }
      if (event.repeat) return;
      if (isHelpKey(event)) showHelp();
      else if (event.key === "ArrowRight") go(1);
      else if (event.key === "ArrowLeft") go(-1);
      else if (event.key === " " || event.code === "Space") {
        event.preventDefault();
        if (!all && params.fixed === null) togglePause();
      } else if (isLetter(event, "f")) toggleFullscreen();
      else if (isLetter(event, "a")) switchMode(!all);
      else if (isLetter(event, "w")) openWeb();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go, switchMode, all, openWeb, helpShown, showHelp, hideHelp, togglePause, params.fixed]);

  const board = order[pos] ?? order[0];
  const data = shutOut(tv.error) ? undefined : tv.data;
  const hasData = data !== undefined;
  const status = params.fixed !== null ? " (고정)" : "";

  let body: ReactNode;
  if (data) body = all ? <AllView tv={data} /> : <BoardView key={board} n={board} tv={data} />;
  else if (tv.isError) body = <Message {...failure(tv.error)} />;
  else body = <Message title="불러오는 중" lines={[]} />;

  const blocked = !data && tv.isError;
  return (
    <MotionContext.Provider value={!reduced}>
      <Stage fill={params.fill}>
        <header style={{ display: "flex", alignItems: "center", gap: 28, height: 64, flex: "none" }}>
          <h1 style={{ fontSize: 40, fontWeight: 700, margin: 0, whiteSpace: "nowrap" }}>
            Jira와 Smartsheet 사용 현황
            <small style={{ fontSize: 28, fontWeight: 500, color: C.ink3, marginLeft: 14, whiteSpace: "pre" }}>{compareText(data, params.range)}</small>
          </h1>
          {blocked ? null : (
            <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 28, fontSize: 28, color: C.ink3, whiteSpace: "nowrap" }}>
              {all || params.fixed !== null ? null : <PauseButton paused={paused} onClick={togglePause} />}
              <ModeSwitch all={all} onChange={switchMode} />
              <WebButton onClick={openWeb} />
              <UpdatedAt updatedAt={tv.dataUpdatedAt} hasData={hasData} />
              <Clock />
            </div>
          )}
        </header>
        <main style={{ flex: 1, minHeight: 0, display: "flex" }}>{body}</main>
        {blocked || all ? null : (
          <footer style={{ height: 40, flex: "none", display: "flex", alignItems: "center", gap: 22, fontSize: 28, color: C.ink3, whiteSpace: "nowrap" }}>
            <LoginLine login={data?.login} />
            <span style={{ display: "flex", gap: 10 }} aria-hidden="true">
              {order.map((n, i) => (
                <i key={n} style={{ width: 14, height: 14, borderRadius: "50%", display: "block", background: i === pos ? C.ink : C.line }} />
              ))}
            </span>
            <span
              role="progressbar"
              aria-label="다음 보드까지"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={rotating || paused ? Math.round(Math.min(1, elapsed / params.intervalMs) * 100) : 0}
              aria-valuetext={paused ? "멈춤" : undefined}
              data-testid={paused ? "tv-paused" : undefined}
              style={{ flex: 1, height: 6, background: C.line, borderRadius: 3, overflow: "hidden" }}
            >
              <b style={{ display: "block", height: "100%", background: C.ink, width: `${rotating || paused ? Math.min(100, (elapsed / params.intervalMs) * 100) : 0}%` }} />
            </span>
            <span data-testid="tv-board-name">
              <b style={{ color: C.ink }}>순환</b> {pos + 1} / {order.length} {boardName(board, data)}
              {status}
            </span>
          </footer>
        )}
        {data ? <StaleBand updatedAt={tv.dataUpdatedAt} hasData={hasData} /> : null}
        {helpShown ? <ShortcutHelp /> : null}
      </Stage>
    </MotionContext.Provider>
  );
}
