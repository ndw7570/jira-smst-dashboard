import type { CSSProperties } from "react";
import type { Tv } from "../../api/tv";
import { Card, Kpi, Waiting } from "../charts";
import { BoardHead, boardStyle, kpiRow, midRow, mmdd, unusedWord } from "../parts";
import { C, fmt } from "../theme";
import { Pair } from "./TrendBoard";
import { RoundDot } from "./TopProjectsBoard";

export interface IdleBin {
  label: string;
  value: number | null;
  color: string;
}

export interface UnusedView {
  total: number | null;
  unused: number | null;
  rate: number | null;
  prev: number | null;
  change: number | null;
  bins: IdleBin[];
}

function minus(a: number | null, b: number | null) {
  return a === null || b === null ? null : a - b;
}

export function unusedView(tv: Tv): UnusedView {
  const people = tv.people ?? null;
  if (!people) return { total: null, unused: null, rate: null, prev: null, change: null, bins: [] };
  const within = people.active_within;
  const unused = minus(people.total, within["30"]);
  const rate = unused === null || !people.total ? null : Math.round((unused / people.total) * 100);
  return {
    total: people.total,
    unused,
    rate,
    prev: people.prev_unused,
    change: minus(unused, people.prev_unused),
    bins: [
      { label: "31~60일 미사용", value: minus(within["60"], within["30"]), color: C.heat4 },
      { label: "61~90일 미사용", value: minus(within["90"], within["60"]), color: C.heat3 },
      { label: "90일 넘게 미사용", value: people.over_90, color: C.bad },
      { label: "사용 기록 없음", value: people.none, color: C.inkFaint },
    ],
  };
}

export function signed(diff: number) {
  return `${diff > 0 ? "+" : diff < 0 ? "−" : ""}${fmt(Math.abs(diff))}`;
}

interface IdleSize {
  label: number;
  value: number;
  bar: number;
  radius: number;
  columns: string;
  gap: number;
  rowGap: number;
}

export const IDLE_ROTATION: IdleSize = { label: 28, value: 32, bar: 30, radius: 8, columns: "250px 1fr 90px", gap: 16, rowGap: 26 };
export const IDLE_ALL: IdleSize = { label: 22, value: 22, bar: 20, radius: 6, columns: "190px 1fr 64px", gap: 12, rowGap: 12 };

export function IdleBars({ bins, base, size, style }: { bins: IdleBin[]; base: number | null; size: IdleSize; style?: CSSProperties }) {
  return (
    <div style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "center", gap: size.rowGap, ...style }}>
      {bins.map((bin) => {
        const width = bin.value === null || !base ? 0 : (bin.value / base) * 100;
        return (
          <div key={bin.label} data-idle-row style={{ display: "grid", gridTemplateColumns: size.columns, alignItems: "center", gap: size.gap }}>
            <span style={{ fontSize: size.label, color: C.ink3, whiteSpace: "nowrap" }}>{bin.label}</span>
            <div style={{ height: size.bar, background: C.track, borderRadius: size.radius, overflow: "hidden" }}>
              <i data-idle-bar style={{ display: "block", height: "100%", width: `${width}%`, background: bin.color, borderRadius: size.radius }} />
            </div>
            <b style={{ fontSize: size.value, textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{bin.value === null ? "-" : `${fmt(bin.value)}명`}</b>
          </div>
        );
      })}
    </div>
  );
}

const TH: CSSProperties = {
  padding: "6px 9px",
  lineHeight: 1.25,
  borderBottom: `2px solid ${C.line}`,
  whiteSpace: "nowrap",
  textAlign: "left",
  fontSize: 28,
  color: C.ink3,
  fontWeight: 500,
};
const TD: CSSProperties = { padding: "10px 9px", whiteSpace: "nowrap", fontSize: 30 };

function LongIdle({ tv }: { tv: Tv }) {
  const rows = tv.people?.longest_idle ?? [];
  if (rows.length === 0) return <Waiting font={28}>-</Waiting>;
  return (
    <div style={{ flex: 1, display: "flex", alignItems: "center" }}>
      <table style={{ width: "100%", borderCollapse: "collapse", fontVariantNumeric: "tabular-nums" }}>
        <thead>
          <tr>
            <th style={TH}>이름</th>
            <th style={TH}>계정</th>
            <th style={TH}>마지막 사용</th>
            <th style={{ ...TH, textAlign: "right" }}>미사용 기간</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={`${row.name}-${i}`}>
              <td style={{ ...TD, fontWeight: 600 }}>{row.name}</td>
              <td style={TD}>
                {row.tools.map((tool) => (
                  <RoundDot key={tool} tool={tool} size={18} style={{ marginRight: 8 }} />
                ))}
              </td>
              <td style={{ ...TD, color: C.ink3 }}>{row.last === null ? "기록 없음" : mmdd(row.last)}</td>
              <td style={{ ...TD, textAlign: "right", fontWeight: 700 }}>{row.days === null ? "-" : `${fmt(row.days)}일`}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function UnusedBoard({ tv, n }: { tv: Tv; n: number }) {
  const view = unusedView(tv);
  const unit = (value: number | null, text: string) => (value === null ? undefined : text);
  return (
    <section style={boardStyle} aria-label="미사용자">
      <BoardHead n={n} title="미사용자" />
      <div style={kpiRow(3)}>
        <Kpi
          label="미사용 인원"
          value={fmt(view.unused)}
          unit={unit(view.unused, "명")}
          delta={view.total === null ? null : <Pair label="전체" value={`${fmt(view.total)}명`} />}
        />
        <Kpi label="미사용 비율" value={fmt(view.rate)} unit={unit(view.rate, "%")} delta={null} />
        <Kpi
          label="직전 30일 대비"
          value={view.change === null ? "-" : signed(view.change)}
          unit={unit(view.change, "명")}
          delta={view.change === null || view.prev === null ? null : <Pair label="직전" value={`${fmt(view.prev)}명`} />}
        />
      </div>
      <div style={midRow("1fr 1fr")}>
        <Card title="미사용 기간별 인원" note={view.unused === null ? unusedWord(tv) : `${unusedWord(tv)} 미사용 ${fmt(view.unused)}명`}>
          {view.bins.length ? <IdleBars bins={view.bins} base={view.unused} size={IDLE_ROTATION} /> : <Waiting font={28}>-</Waiting>}
        </Card>
        <Card title="장기 미사용자" note="상위 5">
          <LongIdle tv={tv} />
        </Card>
      </div>
    </section>
  );
}
