import type { CSSProperties, ReactNode } from "react";
import type { KindCounts, Tv, TvHeadline, TvKind, TvSeats, TvToolKey } from "../api/tv";
import { reasonKo } from "../format";
import { C, TOOL_LABEL, TOOLS } from "./theme";

export function BoardHead({ n, title, note, children }: { n: number; title: string; note: string; children?: ReactNode }) {
  return (
    <div style={{ fontSize: 36, fontWeight: 700, display: "flex", alignItems: "center", gap: 16, height: 52, flex: "none" }}>
      <span
        style={{
          width: 52,
          height: 52,
          borderRadius: "50%",
          background: C.ink,
          color: C.bg,
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          fontSize: 28,
        }}
      >
        {n}
      </span>
      <h2 style={{ fontSize: 36, margin: 0 }}>{title}</h2>
      <span style={{ fontSize: 28, color: C.sub, fontWeight: 400, marginLeft: 6 }}>{note}</span>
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

export function seatSum(tv: Tv): TvSeats | null {
  if (tv.seats.total) return tv.seats.total;
  const present = TOOLS.map((key) => tv.seats[key]).filter((s): s is TvSeats => s !== null);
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

export const KIND_LABEL: Record<TvKind, string> = { added: "생성", changed: "수정", removed: "삭제" };
export const KIND_COLOR: Record<TvKind, { bg: string; fg: string; bar: string }> = {
  added: { bg: "#14532d", fg: C.okSoft, bar: C.ok },
  changed: { bg: "#78350f", fg: C.warnSoft, bar: C.warn },
  removed: { bg: "#7f1d1d", fg: C.badSoft, bar: C.bad },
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
        background: jira ? "#1e3a8a" : "#7c2d12",
        color: jira ? "#bfdbfe" : "#fed7aa",
      }}
    >
      {TOOL_LABEL[tool]}
    </span>
  );
}

export function byToolText(byTool: Record<TvToolKey, KindCounts>, kind: TvKind) {
  return `Jira ${byTool.jira[kind]} · Smartsheet ${byTool.smartsheet[kind]}`;
}

export const reasonText = reasonKo;

export const cellPad: CSSProperties = { padding: "6px 10px", lineHeight: 1.25, borderBottom: `2px solid ${C.line}`, whiteSpace: "nowrap", textAlign: "left" };
