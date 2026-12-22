import type { CSSProperties, ReactNode } from "react";
import type { KindCounts, Tv, TvHeadline, TvKind, TvRange, TvSeats, TvSinceSlot, TvToolKey, TvToolSeats } from "../api/tv";
import { prevTag, reasonKo, shortestCovered } from "../format";
import { C, TOOL_LABEL, TOOLS, fmt, monthLabel } from "./theme";

export function BoardHead({ n, title, note, children }: { n: number; title: string; note: string; children?: ReactNode }) {
  return (
    <div style={{ fontSize: 36, fontWeight: 700, display: "flex", alignItems: "center", gap: 16, height: 52, flex: "none" }}>
      <span
        style={{
          width: 52,
          height: 52,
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
      <h2 style={{ fontSize: 36, margin: 0 }}>{title}</h2>
      <span style={{ fontSize: 28, color: C.ink3, fontWeight: 400, marginLeft: 6 }}>{note}</span>
      {children}
    </div>
  );
}

export const boardStyle: CSSProperties = { flex: 1, display: "flex", flexDirection: "column", gap: 20, minHeight: 0, width: "100%" };

export function kpiRow(columns: number): CSSProperties {
  return { display: "grid", gridTemplateColumns: `repeat(${columns}, 1fr)`, gap: 20, flex: "none" };
}

export function midRow(columns: string): CSSProperties {
  return { flex: 1, display: "grid", gridTemplateColumns: columns, gap: 20, minHeight: 0 };
}

export function overall(tv: Tv): (TvHeadline & { prev: TvHeadline | null }) | null {
  if (tv.total) return tv.total;
  const only = TOOLS.map((key) => tv.tools[key]).find((tool) => tool !== null);
  return only ?? null;
}

export function prevDays(tv: Tv, tool?: TvToolKey): number {
  return (tool ? tv.prev.covered[tool] : shortestCovered(tv.prev.covered)) ?? tv.period.days;
}

export function prevSuffix(tv: Tv, tool?: TvToolKey): string {
  return prevTag(prevDays(tv, tool));
}

export function rangeText(tv: Tv | undefined, range: TvRange): string {
  if (range.from === null && range.to === null) return "최근 30일";
  if (tv) return `${mmdd(tv.period.from)} ~ ${mmdd(tv.period.to)}`;
  return `${range.from === null ? "-" : mmdd(range.from)} ~ ${range.to === null ? "-" : mmdd(range.to)}`;
}

export function compareText(tv: Tv | undefined, range: TvRange): string {
  const head = rangeText(tv, range);
  if (!tv) return head;
  const days = prevDays(tv);
  return `${head}  ${days === 0 ? "직전 기록 없음" : `직전 ${days}일과 비교`}`;
}

export function periodWord(tv: Tv): string {
  return tv.period.to === tv.today ? `최근 ${tv.period.days}일` : `${mmdd(tv.period.from)} ~ ${mmdd(tv.period.to)}`;
}

export function prevWord(tv: Tv): string {
  return `직전 ${tv.period.days}일`;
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

export function monthTotals(tv: Tv, pick: "seat_months" | "unused_months" | "reclaimed_months") {
  const present = TOOLS.map((key) => tv.tools[key]).filter((tool) => tool !== null);
  if (present.length === 0) return { labels: [] as string[], values: [] as (number | null)[] };
  const base = present[0][pick];
  const values = base.map((_, i) => {
    const parts = present.map((tool) => tool[pick][i]?.value ?? null);
    return parts.every((v) => v === null) ? null : parts.reduce<number>((sum, v) => sum + (v ?? 0), 0);
  });
  return { labels: base.map((point) => point.month), values };
}

export const mmdd = (day: string) => day.slice(5);

export function sinceText(slot: TvSinceSlot) {
  return `기록 시작 ${mmdd(slot.from)}, ${mmdd(slot.since)} 부터 보입니다`;
}

export function monthsPending(tv: Tv) {
  const slot = tv.since.months;
  return slot && slot.since > tv.today ? slot : null;
}

export function eventsPending(tv: Tv) {
  const slot = tv.since.events;
  return slot && slot.since > tv.period.from ? slot : null;
}

export function reviewPending(tv: Tv) {
  const slot = tv.since.review;
  return slot && slot.since > tv.today ? slot : null;
}

export function sinceLine(slot: TvSinceSlot) {
  return `${mmdd(slot.since)} 부터 보입니다`;
}

export function waitingKpi(value: number | null, slot: TvSinceSlot | null) {
  return value === null && slot ? { unit: undefined, delta: sinceLine(slot), spark: undefined } : {};
}

function singleMonth(tv: Tv, values: (number | null)[], labels: string[]) {
  const filled = values.flatMap((value, i) => (value === null ? [] : [i]));
  if (values.length === 0 || (filled.length > 1 && !monthsPending(tv))) return null;
  const i = filled.length ? filled[filled.length - 1] : values.length - 1;
  return { month: labels[i], value: values[i] };
}

export function MonthsOr({
  tv,
  values,
  labels,
  font,
  big,
  format = fmt,
  quiet = false,
  children,
}: {
  tv: Tv;
  values: (number | null)[];
  labels: string[];
  font: number;
  big: number;
  format?: (value: number | null) => string;
  quiet?: boolean;
  children: ReactNode;
}) {
  const single = singleMonth(tv, values, labels);
  if (!single) return <>{children}</>;
  const slot = quiet ? null : monthsPending(tv);
  return (
    <div
      data-testid="month-single"
      style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 10, textAlign: "center", minWidth: 0 }}
    >
      <b style={{ fontSize: big, fontWeight: 800, lineHeight: 1, fontVariantNumeric: "tabular-nums" }}>{format(single.value)}</b>
      <span style={{ fontSize: font, color: C.ink3 }}>{monthLabel(single.month)}</span>
      {slot ? <span style={{ fontSize: font, color: C.ink3 }}>{sinceText(slot)}</span> : null}
    </div>
  );
}

export const KIND_LABEL: Record<TvKind, string> = { added: "생성", changed: "수정", removed: "삭제" };
export const KIND_COLOR: Record<TvKind, { bg: string; fg: string; bar: string }> = {
  added: { bg: C.okSoft, fg: C.okInk, bar: C.ok },
  changed: { bg: C.warnSoft, fg: C.warnInk, bar: C.warn },
  removed: { bg: C.badSoft, fg: C.badInk, bar: C.bad },
};
export const KINDS: TvKind[] = ["added", "changed", "removed"];

export function KindTag({ kind, font }: { kind: TvKind; font: number }) {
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
      }}
    >
      {KIND_LABEL[kind]}
    </span>
  );
}

export function ToolTag({ tool, font }: { tool: TvToolKey; font: number }) {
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
      }}
    >
      {TOOL_LABEL[tool]}
    </span>
  );
}

export function byToolText(byTool: Record<TvToolKey, KindCounts>, kind: TvKind) {
  return `Jira ${byTool.jira[kind]}  Smartsheet ${byTool.smartsheet[kind]}`;
}

export const reasonText = reasonKo;

export const cellPad: CSSProperties = { padding: "6px 10px", lineHeight: 1.25, borderBottom: `2px solid ${C.line}`, whiteSpace: "nowrap", textAlign: "left" };
