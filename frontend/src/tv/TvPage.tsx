import { memo, useCallback, useEffect, useMemo, useRef, useState, type ComponentType, type ReactNode } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { ApiError } from "../api/envelope";
import { TV_REFRESH_MS, rangeSearch, useTv, type Tv } from "../api/tv";
import { AccountsBoard } from "./boards/AccountsBoard";
import { AllView } from "./boards/AllView";
import { EventsBoard } from "./boards/EventsBoard";
import { PEOPLE_BOARD_TITLE, PeopleWorkBoard } from "./boards/PeopleWorkBoard";
import { TopProjectsBoard } from "./boards/TopProjectsBoard";
import { TrendBoard } from "./boards/TrendBoard";
import { UnusedBoard } from "./boards/UnusedBoard";
import { UsageBoard } from "./boards/UsageBoard";
import { kstTime, useNow, useReducedMotion, useStageScale } from "./hooks";
import { BOARD_COUNT, BOARD_MAX, PEOPLE_BOARD, parseTvParams } from "./params";
import { rangeText } from "./parts";
import { C, MotionContext, SAFE, STAGE_H, STAGE_W, STALE_MS, fadeIn, fmt, useMotion } from "./theme";
import "./tv.css";

export const HELP_SHOWN_MS = 5_000;
export const PERSON_MS = 8_000;

interface BoardEntry {
  name: string;
  Board: ComponentType<{ tv: Tv; n: number }> | null;
}

const BOARDS: BoardEntry[] = [
  { name: "계정 현황", Board: AccountsBoard },
  { name: "사용량 현황", Board: UsageBoard },
  { name: "활동 상위 프로젝트", Board: TopProjectsBoard },
  { name: PEOPLE_BOARD_TITLE, Board: null },
  { name: "계정 추이", Board: TrendBoard },
  { name: "미사용자", Board: UnusedBoard },
  { name: "계정 변동", Board: EventsBoard },
];

const BOARDS_WITHOUT_PEOPLE = BOARDS.filter((entry) => entry.Board !== null);

function shownBoards(people: boolean) {
  return people ? BOARDS : BOARDS_WITHOUT_PEOPLE;
}

const ALL_STEP = 0;
const ALL_STEP_SCALE = 1.5;

function boardsUpTo(count: number) {
  return Array.from({ length: count }, (_, i) => i + 1);
}

const BoardView = memo(function BoardView({
  n,
  entry,
  tv,
  person,
  least,
  onPick,
  onPickLeast,
}: {
  n: number;
  entry: BoardEntry | undefined;
  tv: Tv;
  person: number;
  least: number | null;
  onPick: (index: number) => void;
  onPickLeast: (index: number) => void;
}) {
  const motion = useMotion();
  if (!entry) throw new Error(`보드 ${n} 은 없는 보드입니다`);
  const { Board } = entry;
  return (
    <div data-testid="tv-board" data-board={n} style={{ flex: 1, display: "flex", minHeight: 0, ...fadeIn(motion) }}>
      {Board ? <Board tv={tv} n={n} /> : <PeopleWorkBoard tv={tv} n={n} person={person} least={least} onPick={onPick} onPickLeast={onPickLeast} />}
    </div>
  );
});

function useStale(updatedAt: number, hasData: boolean) {
  const now = useNow(1000);
  return hasData && now - updatedAt > STALE_MS;
}

function StaleBand({ updatedAt, hasData }: { updatedAt: number; hasData: boolean }) {
  const stale = useStale(updatedAt, hasData);
  if (!stale) return null;
  return (
    <div
      role="alert"
      style={{ position: "absolute", left: 0, right: 0, top: 0, background: C.bad, color: C.ink, fontSize: 30, fontWeight: 700, textAlign: "center", padding: 10, borderRadius: 12, zIndex: 5 }}
    >
      데이터 멈춤, 마지막 갱신 {kstTime(updatedAt, false)} 뒤 {STALE_MS / 1000}초 넘게 새 데이터를 받지 못했습니다
    </div>
  );
}

function secondsUntil(at: number, now: number) {
  return Math.max(0, Math.ceil((at - now) / 1000));
}

function NextRefresh({ updatedAt, fetchedAt, hasData }: { updatedAt: number; fetchedAt: number; hasData: boolean }) {
  const now = useNow(1000);
  const stale = useStale(updatedAt, hasData);
  return (
    <span data-testid="tv-refresh" style={{ display: "inline-flex", alignItems: "center", gap: 9, fontVariantNumeric: "tabular-nums" }}>
      <i style={{ width: 15, height: 15, borderRadius: "50%", display: "inline-block", background: stale ? C.bad : C.ok }} />
      갱신 {hasData ? `${secondsUntil(fetchedAt + TV_REFRESH_MS, now)}초 후` : "-"}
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
        padding: "6px 20px",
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
    <span role="group" aria-label="화면 방식" style={{ display: "inline-flex", border: `2px solid ${C.line}`, borderRadius: 13, overflow: "hidden" }}>
      {button(!all, "순환", false)}
      {button(all, "전체", true)}
    </span>
  );
}

function WebButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={{ all: "unset", cursor: "pointer", padding: "6px 20px", fontSize: 28, color: C.ink3, border: `2px solid ${C.line}`, borderRadius: 13 }}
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
      style={{ all: "unset", cursor: "pointer", padding: "6px 20px", fontSize: 28, color: C.ink }}
    >
      {paused ? "▶" : "❚❚"}
    </button>
  );
}

const SHORTCUTS: [string, string][] = [
  ["A", "순환 ↔ 전체"],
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
  return { title: "데이터를 받지 못했습니다", lines: [message, `${TV_REFRESH_MS / 1000}초마다 다시 시도합니다`] };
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

  const data = shutOut(tv.error) ? undefined : tv.data;
  const peopleWork = data?.people_work ?? null;
  const peopleCount = peopleWork?.people.length ?? 0;
  const shown = shownBoards(peopleWork !== null);
  const boardCount = shown.length;
  const peopleBoard = peopleWork ? PEOPLE_BOARD : null;
  const peopleMissing = data !== undefined && peopleWork === null;
  const fixed = params.fixed !== null && params.fixed > boardCount && peopleMissing ? null : params.fixed;
  const boards = useMemo(() => {
    const every = boardsUpTo(boardCount);
    if (!params.listed) return every;
    const kept = params.boards.filter((n) => n <= boardCount);
    return kept.length > 0 ? kept : every;
  }, [params.listed, params.boards, boardCount]);

  const order = useMemo(() => [ALL_STEP, ...(fixed !== null ? boardsUpTo(boardCount) : boards)], [fixed, boardCount, boards]);
  const [pos, setPos] = useState(params.fixed !== null ? params.fixed : 0);
  const [paused, setPaused] = useState(false);
  const [all, setAll] = useState(params.all);
  const [elapsed, setElapsed] = useState(0);
  const [cursor, setCursor] = useState(0);
  const person = cursor < peopleCount ? cursor : 0;
  const [leastPick, setLeastPick] = useState<number | null>(null);
  const least = leastPick !== null && leastPick < (peopleWork?.least_people.length ?? 0) ? leastPick : null;
  const startedAt = useRef(0);
  const elapsedRef = useRef(0);
  const personAt = useRef(0);
  const personSpent = useRef(0);

  useEffect(() => {
    params.warnings.forEach((warning) => console.warn(`TV 주소: ${warning}`));
  }, [params.warnings]);

  const asksLast = params.fixed === BOARD_MAX || (params.listed && params.boards.includes(BOARD_MAX));
  useEffect(() => {
    if (peopleMissing && asksLast) console.warn(`TV 주소: ${PEOPLE_BOARD_TITLE}이 꺼져 있어 보드가 ${BOARD_COUNT} 개라 보드 ${BOARD_MAX} 은 뺐습니다`);
  }, [peopleMissing, asksLast]);

  const restartPerson = useCallback(() => {
    personAt.current = Date.now();
    personSpent.current = 0;
  }, []);

  const restart = useCallback(() => {
    startedAt.current = Date.now();
    elapsedRef.current = 0;
    setElapsed(0);
    setCursor(0);
    setLeastPick(null);
    restartPerson();
  }, [restartPerson]);

  const pickPerson = useCallback((index: number) => {
    const now = Date.now();
    const spent = index * PERSON_MS;
    setCursor(index);
    setLeastPick(null);
    personAt.current = now;
    personSpent.current = 0;
    startedAt.current = now - spent;
    elapsedRef.current = spent;
    setElapsed(spent);
  }, []);

  const pickLeast = useCallback(
    (index: number) => {
      pickPerson(person);
      setLeastPick(index);
    },
    [pickPerson, person],
  );

  const go = useCallback(
    (delta: number) => {
      if (fixed !== null) return;
      setPos((p) => (p + delta + order.length) % order.length);
      restart();
    },
    [fixed, order.length, restart],
  );

  const togglePause = useCallback(() => setPaused((value) => !value), []);

  const switchMode = useCallback(
    (next: boolean) => {
      setAll(next);
      restart();
    },
    [restart],
  );

  const step = order[pos] ?? order[0];
  const onPeople = step === peopleBoard && !all;
  const stepMs = step === ALL_STEP ? params.intervalMs * ALL_STEP_SCALE : step === peopleBoard && peopleCount > 0 ? peopleCount * PERSON_MS : params.intervalMs;
  const rotating = fixed === null && !paused && !all;
  const ticking = rotating || (onPeople && !paused);
  useEffect(() => {
    if (!ticking) return;
    startedAt.current = Date.now() - elapsedRef.current;
    personAt.current = Date.now() - personSpent.current;
    const id = setInterval(() => {
      const now = Date.now();
      if (onPeople && peopleCount > 0) {
        const steps = Math.floor((now - personAt.current) / PERSON_MS);
        if (steps > 0) {
          setCursor((c) => ((c < peopleCount ? c : 0) + steps) % peopleCount);
          setLeastPick(null);
          personAt.current += steps * PERSON_MS;
        }
        personSpent.current = now - personAt.current;
      }
      if (!rotating) return;
      const spent = now - startedAt.current;
      if (spent >= stepMs) {
        setPos((p) => (p + 1) % order.length);
        setCursor(0);
        setLeastPick(null);
        startedAt.current = now;
        elapsedRef.current = 0;
        setElapsed(0);
        personAt.current = now;
        personSpent.current = 0;
      } else {
        elapsedRef.current = spent;
        setElapsed(spent);
      }
    }, 250);
    return () => clearInterval(id);
  }, [ticking, rotating, onPeople, peopleCount, stepMs, order.length]);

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
        if (!all && (fixed === null || fixed === peopleBoard)) togglePause();
      } else if (isLetter(event, "f")) toggleFullscreen();
      else if (isLetter(event, "a")) switchMode(!all);
      else if (isLetter(event, "w")) openWeb();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go, switchMode, all, openWeb, helpShown, showHelp, hideHelp, togglePause, fixed, peopleBoard]);

  const showingAll = all || step === ALL_STEP;
  const hasData = data !== undefined;

  let body: ReactNode;
  if (data) body = showingAll ? <AllView tv={data} /> : <BoardView key={step} n={step} entry={shown[step - 1]} tv={data} person={person} least={least} onPick={pickPerson} onPickLeast={pickLeast} />;
  else if (tv.isError) body = <Message {...failure(tv.error)} />;
  else body = <Message title="불러오는 중" lines={[]} />;

  const blocked = !data && tv.isError;
  return (
    <MotionContext.Provider value={!reduced}>
      <Stage fill={params.fill}>
        <header style={{ display: "flex", alignItems: "center", gap: 26, height: 59, flex: "none" }}>
          <h1 style={{ fontSize: showingAll ? 28 : 32, fontWeight: 700, margin: 0, whiteSpace: "nowrap" }}>
            Jira와 Smartsheet 사용 현황
            <small style={{ fontSize: 28, fontWeight: 500, color: C.ink3, marginLeft: 13, whiteSpace: "pre" }}>{rangeText(data, params.range)}</small>
          </h1>
          {blocked ? null : (
            <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 26, fontSize: 28, color: C.ink3, whiteSpace: "nowrap" }}>
              {all || (fixed !== null && fixed !== peopleBoard) ? null : <PauseButton paused={paused} onClick={togglePause} />}
              <ModeSwitch all={all} onChange={switchMode} />
              <WebButton onClick={openWeb} />
              <NextRefresh updatedAt={tv.dataUpdatedAt} fetchedAt={Math.max(tv.dataUpdatedAt, tv.errorUpdatedAt)} hasData={hasData} />
            </div>
          )}
        </header>
        <main style={{ flex: 1, minHeight: 0, display: "flex" }}>{body}</main>
        {blocked || showingAll ? null : (
          <footer style={{ height: 37, flex: "none", display: "flex", alignItems: "center", gap: 20, fontSize: 28, lineHeight: 1.2, color: C.ink3, whiteSpace: "nowrap" }}>
            {data ? (
              <span data-testid="tv-login" style={{ display: "flex", gap: 26, color: C.ink2 }}>
                <span>대시보드 로그인 {fmt(data.login.ok_today)}회</span>
              </span>
            ) : null}
            <span style={{ display: "flex", gap: 9 }} aria-hidden="true">
              {order.slice(1).map((n, i) => (
                <i key={n} style={{ width: 13, height: 13, borderRadius: "50%", display: "block", background: i === pos - 1 ? C.ink : C.line }} />
              ))}
            </span>
            {onPeople && peopleCount > 0 ? (
              <span data-testid="tv-person">
                사람 {(person % peopleCount) + 1} / {peopleCount}
              </span>
            ) : null}
            <span
              role="progressbar"
              aria-label="다음 보드까지"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={rotating || paused ? Math.round(Math.min(1, elapsed / stepMs) * 100) : 0}
              aria-valuetext={paused ? "멈춤" : undefined}
              data-testid={paused ? "tv-paused" : undefined}
              style={{ flex: 1, height: 6, background: C.line, borderRadius: 3, overflow: "hidden" }}
            >
              <b style={{ display: "block", height: "100%", background: C.ink, width: `${rotating || paused ? Math.min(100, (elapsed / stepMs) * 100) : 0}%` }} />
            </span>
            <span data-testid="tv-board-name">
              <b style={{ color: C.ink }}>순환</b> {step} / {boardCount} {shown[step - 1]?.name}
            </span>
          </footer>
        )}
        {data ? <StaleBand updatedAt={tv.dataUpdatedAt} hasData={hasData} /> : null}
        {helpShown ? <ShortcutHelp /> : null}
      </Stage>
    </MotionContext.Provider>
  );
}
