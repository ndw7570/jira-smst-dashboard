import type { CSSProperties, ReactNode } from "react";
import type { KindCounts, Tv, TvHeadline, TvKind, TvMonth, TvRange, TvSeats, TvToolKey, TvToolSeats } from "../api/tv";
import { reasonKo, shortestCovered } from "../format";
import type { StackPiece } from "./charts";
import { C, ROTATION_SCALE, TOOL_COLOR, TOOL_LABEL, TOOLS } from "./theme";

export function BoardHead({ n, title, children }: { n: number; title: string; children?: ReactNode }) {
  return (
    <div style={{ fontSize: ROTATION_SCALE.title, fontWeight: 700, display: "flex", alignItems: "center", gap: 15, height: 48, flex: "none" }}>
      <span
        style={{
          width: 48,
          height: 48,
          borderRadius: "50%",
          background: C.ink,
          color: C.page,
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          fontSize: 28,
        }}
      >
        {n}
      </span>
      <h2 style={{ fontSize: ROTATION_SCALE.title, margin: 0 }}>{title}</h2>
      {children}
    </div>
  );
}

export const boardStyle: CSSProperties = { flex: 1, display: "flex", flexDirection: "column", gap: 18, minHeight: 0, width: "100%" };

export function kpiRow(columns: number): CSSProperties {
  return { display: "grid", gridTemplateColumns: `repeat(${columns}, 1fr)`, gap: 18, flex: "none" };
}

export function midRow(columns: string): CSSProperties {
  return { flex: 1, display: "grid", gridTemplateColumns: columns, gap: 18, minHeight: 0 };
}

export function overall(tv: Tv): (TvHeadline & { prev: TvHeadline | null }) | null {
  if (tv.total) return tv.total;
  const only = TOOLS.map((key) => tv.tools[key]).find((tool) => tool !== null);
  return only ?? null;
}

export function prevDays(tv: Tv, tool?: TvToolKey): number {
  return (tool ? tv.prev.covered[tool] : shortestCovered(tv.prev.covered)) ?? tv.period.days;
}

export function cardTag(tv: Tv, days: number): string {
  return days === 0 || days === prevDays(tv) ? "" : `직전 ${days}일`;
}

const DAY_MS = 86_400_000;
const UNUSED_DAYS = 30;

function recordedDays(tv: Tv, to: string, cap: number): number {
  const from = activityFrom(tv);
  if (from === null) return cap;
  return Math.min(cap, Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS) + 1);
}

function recentDays(tv: Tv): number {
  return recordedDays(tv, tv.period.to, tv.period.days);
}

export function unusedWord(tv: Tv): string {
  return `최근 ${recordedDays(tv, tv.today, UNUSED_DAYS)}일`;
}

export function rangeText(tv: Tv | undefined, range: TvRange): string {
  if (range.from === null && range.to === null) return tv ? `최근 ${recentDays(tv)}일` : "최근 30일";
  if (tv) return `${mmdd(tv.period.from)} ~ ${mmdd(tv.period.to)}`;
  return `${range.from === null ? "-" : mmdd(range.from)} ~ ${range.to === null ? "-" : mmdd(range.to)}`;
}

export function periodWord(tv: Tv): string {
  return tv.period.to === tv.today ? `최근 ${recentDays(tv)}일` : `${mmdd(tv.period.from)} ~ ${mmdd(tv.period.to)}`;
}

export function seatSum(tv: Tv): TvSeats | null {
  if (tv.seats.total) return tv.seats.total;
  const present = TOOLS.map((key) => tv.seats[key]).filter((s): s is TvToolSeats => s !== null);
  if (present.length === 0) return null;
  const nullable = (pick: (s: TvSeats) => number | null) =>
    present.some((s) => pick(s) === null) ? null : present.reduce((sum, s) => sum + (pick(s) ?? 0), 0);
  return {
    seats: present.reduce((sum, s) => sum + s.seats, 0),
    unused: present.reduce((sum, s) => sum + s.unused, 0),
    freed: nullable((s) => s.freed),
    reused: nullable((s) => s.reused),
    freed_total: present.reduce((sum, s) => sum + s.freed_total, 0),
  };
}

export interface MonthPoint {
  month: string;
  value: number;
}

function recorded(tv: Tv, i: number) {
  return TOOLS.some((key) => (tv.tools[key]?.seat_months[i]?.value ?? null) !== null);
}

export function monthTotals(tv: Tv, pick: "seat_months" | "unused_months" | "reclaimed_months"): MonthPoint[] {
  const present = TOOLS.map((key) => tv.tools[key]).filter((tool) => tool !== null);
  if (present.length === 0) return [];
  return present[0][pick].flatMap((point, i) => {
    const parts = present.map((tool) => tool[pick][i]?.value ?? null);
    if (parts.every((v) => v === null) || !recorded(tv, i)) return [];
    return [{ month: point.month, value: parts.reduce<number>((sum, v) => sum + (v ?? 0), 0) }];
  });
}

export interface MonthStack extends MonthPoint {
  pieces: StackPiece[];
}

export function monthStacks(tv: Tv, pick: "seat_months" | "unused_months"): MonthStack[] {
  const present = TOOLS.filter((key) => tv.tools[key] !== null);
  return monthTotals(tv, pick).map((point) => ({
    ...point,
    pieces: present.map((key) => ({
      key,
      value: tv.tools[key]![pick].find((m) => m.month === point.month)?.value ?? 0,
      color: TOOL_COLOR[key],
    })),
  }));
}

export const MONTH_SLOTS = 6;

export interface MonthSlot {
  month: string;
  value: number | null;
  pieces: StackPiece[];
}

export function monthSlots(tv: Tv, pick: "seat_months" | "unused_months"): MonthSlot[] {
  const first = TOOLS.map((key) => tv.tools[key]).find((tool) => tool !== null);
  if (!first) return [];
  const stacks = new Map(monthStacks(tv, pick).map((stack) => [stack.month, stack]));
  return first.seat_months.slice(-MONTH_SLOTS).map(({ month }) => stacks.get(month) ?? { month, value: null, pieces: [] });
}

export function toolMonthSlots(months: TvMonth[]): TvMonth[] {
  return months.slice(-MONTH_SLOTS);
}

export function unusedRates(tv: Tv, tool: TvToolKey): (number | null)[] {
  const data = tv.tools[tool];
  if (!data) return [];
  return toolMonthSlots(data.seat_months).map(({ month, value: seats }) => {
    const unused = data.unused_months.find((m) => m.month === month)?.value ?? null;
    return seats === null || unused === null || seats === 0 ? null : Math.round((unused / seats) * 100);
  });
}

export const mmdd = (day: string) => day.slice(5);

export function activityFrom(tv: Tv): string | null {
  return tv.since.review?.from ?? null;
}

export function eventsFrom(tv: Tv): string | null {
  return tv.since.events?.since ?? null;
}

export function fromDay<T extends { day: string }>(days: T[], start: string | null): T[] {
  return start === null ? days : days.filter((day) => day.day >= start);
}

export const KIND_LABEL: Record<TvKind, string> = { added: "생성", changed: "수정", removed: "삭제" };
export const KIND_COLOR: Record<TvKind, { bg: string; fg: string; bar: string }> = {
  added: { bg: C.okSoft, fg: C.okInk, bar: C.ok },
  changed: { bg: C.warnSoft, fg: C.warnInk, bar: C.warn },
  removed: { bg: C.badSoft, fg: C.badInk, bar: C.bad },
};
export const KINDS: TvKind[] = ["added", "changed", "removed"];

export function KindTag({ kind, font, lineHeight }: { kind: TvKind; font: number; lineHeight?: number }) {
  return (
    <span
      style={{
        display: "inline-block",
        borderRadius: 999,
        padding: "1px 14px",
        fontSize: font,
        fontWeight: 600,
        background: KIND_COLOR[kind].bg,
        color: KIND_COLOR[kind].fg,
        lineHeight,
      }}
    >
      {KIND_LABEL[kind]}
    </span>
  );
}

export function ToolTag({ tool, font, lineHeight }: { tool: TvToolKey; font: number; lineHeight?: number }) {
  const jira = tool === "jira";
  return (
    <span
      style={{
        display: "inline-block",
        borderRadius: 999,
        padding: "1px 12px",
        fontSize: font,
        fontWeight: 600,
        background: jira ? C.jiraSoft : C.ssSoft,
        color: jira ? C.jiraSoftInk : C.ssSoftInk,
        lineHeight,
      }}
    >
      {TOOL_LABEL[tool]}
    </span>
  );
}

export function ToolDot({ tool, size }: { tool: TvToolKey; size: number }) {
  return (
    <i
      data-tool-dot
      style={{ display: "inline-block", width: size, height: size, borderRadius: 4, background: TOOL_COLOR[tool], marginRight: 9, verticalAlign: -2 }}
    />
  );
}

export function byToolText(byTool: Record<TvToolKey, KindCounts>, kind: TvKind) {
  return `Jira ${byTool.jira[kind]}  Smartsheet ${byTool.smartsheet[kind]}`;
}

export const reasonText = reasonKo;

export const cellPad: CSSProperties = { padding: "6px 10px", lineHeight: 1.25, borderBottom: `2px solid ${C.line}`, whiteSpace: "nowrap", textAlign: "left" };
