import type { Tv, TvMoney, TvSeats, TvSinceSlot } from "../../api/tv";
import { Card, Kpi, VBars, Waiting } from "../charts";
import { BoardHead, MonthsOr, boardStyle, kpiRow, midRow, mmdd, monthTotals, seatSum, sinceOr } from "../parts";
import { C, fmt, monthLabel, won } from "../theme";

export interface Step {
  label: string;
  value: number | null;
  kind: "base" | "minus" | "plus";
}

export function stack(steps: Step[]) {
  const bars: (Step & { low: number; high: number })[] = [];
  let level = 0;
  for (const step of steps) {
    const v = step.value ?? 0;
    const low = step.kind === "base" ? 0 : step.kind === "minus" ? level - v : level;
    const high = step.kind === "base" ? v : step.kind === "minus" ? level : level + v;
    level = step.kind === "minus" ? low : high;
    bars.push({ ...step, low, high });
  }
  return bars;
}

export function Waterfall({
  steps,
  end,
  format,
  width,
  height,
  font,
  since = null,
}: {
  steps: Step[];
  end?: { label: string; value: number | null };
  format: (value: number | null) => string;
  width: number;
  height: number;
  font: number;
  since?: TvSinceSlot | null;
}) {
  const empty = since ? `${mmdd(since.since)} 부터` : "-";
  const bars = stack(steps);
  const all = [...bars.flatMap((b) => [b.low, b.high]), end?.value ?? 0];
  const max = Math.max(1, ...all) * 1.08;
  const top = font + 28;
  const bottom = font + 24;
  const y = (v: number) => top + (height - top - bottom) * (1 - Math.max(0, v) / max);
  const count = bars.length + (end ? 1 : 0);
  const slot = (width - 20) / count;
  const bw = Math.min(150, slot * 0.68);
  const x = (i: number) => 10 + slot * i + (slot - bw) / 2;
  const color = (kind: Step["kind"]) => (kind === "base" ? C.dim : kind === "minus" ? C.bad : C.ok);
  const sign = (kind: Step["kind"]) => (kind === "minus" ? "−" : kind === "plus" ? "+" : "");
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} data-testid="waterfall" style={{ flex: "none" }}>
      {bars.map((bar, i) => (
        <g key={bar.label}>
          {i > 0 ? (
            <line
              x1={x(i - 1) + bw}
              x2={x(i)}
              y1={y(bar.kind === "plus" ? bar.low : bar.high)}
              y2={y(bar.kind === "plus" ? bar.low : bar.high)}
              stroke={C.dim}
              strokeDasharray="8 8"
              strokeWidth={2}
            />
          ) : null}
          <rect x={x(i)} y={y(bar.high)} width={bw} height={Math.max(4, y(bar.low) - y(bar.high))} rx={10} fill={color(bar.kind)} />
          <text x={x(i) + bw / 2} y={y(bar.high) - 14} textAnchor="middle" fontSize={font} fontWeight={800} fill={bar.kind === "minus" ? C.badSoft : bar.kind === "plus" ? C.okSoft : C.ink}>
            {bar.value === null ? empty : `${sign(bar.kind)}${format(bar.value)}`}
          </text>
          <text x={x(i) + bw / 2} y={height - 10} textAnchor="middle" fontSize={font} fill={C.sub}>
            {bar.label}
          </text>
        </g>
      ))}
      {end ? (
        <g>
          <rect x={x(bars.length)} y={y(end.value ?? 0)} width={bw} height={Math.max(4, y(0) - y(end.value ?? 0))} rx={10} fill={C.vio} />
          <text x={x(bars.length) + bw / 2} y={y(end.value ?? 0) - 14} textAnchor="middle" fontSize={font} fontWeight={800} fill={C.ink}>
            {end.value === null ? empty : format(end.value)}
          </text>
          <text x={x(bars.length) + bw / 2} y={height - 10} textAnchor="middle" fontSize={font} fill={C.sub}>
            {end.label}
          </text>
        </g>
      ) : null}
    </svg>
  );
}

export function splitWon(value: number | null): { num: string; unit: string } {
  const text = won(value);
  const match = /^(.*?)(만원|원)$/.exec(text);
  return match ? { num: match[1], unit: match[2] } : { num: text, unit: "" };
}

export const manwon = (value: number | null) => (value === null ? "-" : Math.round(value / 10_000).toLocaleString("ko-KR"));

export function moneySteps(money: TvMoney): Step[] {
  return [
    { label: "좌석 비용", value: money.seat_cost, kind: "base" },
    { label: "새는 돈", value: money.leaking, kind: "minus" },
    { label: "아낀 돈", value: money.saved, kind: "plus" },
    { label: "안 산 좌석", value: money.not_bought, kind: "plus" },
  ];
}

export function seatSteps(seats: TvSeats): Step[] {
  return [
    { label: "좌석", value: seats.seats, kind: "base" },
    { label: "미사용", value: seats.unused, kind: "minus" },
    { label: "해제", value: seats.freed, kind: "plus" },
    { label: "안 산 좌석", value: seats.reused, kind: "plus" },
  ];
}

function MoneyView({ tv, money }: { tv: Tv; money: TvMoney }) {
  const since = tv.since.reclaim;
  const kpi = (label: string, value: number | null, delta: string) => {
    if (value === null && since) return <Kpi label={label} value={mmdd(since.since)} unit="부터" delta={delta} />;
    const parts = splitWon(value);
    return <Kpi label={label} value={parts.num} unit={parts.unit} delta={delta} />;
  };
  return (
    <section style={boardStyle} aria-label="돈">
      <BoardHead n={4} title="돈" note="새는 돈 · 아낀 돈 · 새로 안 산 돈">
        <span style={{ marginLeft: 14, borderRadius: 999, padding: "2px 16px", fontSize: 28, background: "#3b2f0b", color: C.warnSoft, fontWeight: 600 }}>
          설정한 단가 기준
        </span>
      </BoardHead>
      <div style={kpiRow(4)}>
        {kpi("지금 새는 돈 / 월", money.leaking, "미사용 좌석 × 단가")}
        {kpi("아낀 돈 · 누적", money.saved_total, "해제한 좌석 × 단가")}
        {kpi("1년이면", money.annual, "누적 × 12")}
        {kpi("새로 안 산 돈", money.not_bought, "해제 좌석을 신규에게")}
      </div>
      <div style={midRow("1.3fr 1fr")}>
        <Card title="좌석 비용은 어디로 가나" note="한 달 기준">
          <div style={{ flex: 1, display: "flex", alignItems: "center" }}>
            <Waterfall steps={moneySteps(money)} end={{ label: "결과", value: money.waterfall_end }} format={won} width={960} height={440} font={30} since={since} />
          </div>
        </Card>
        <Card title="월별 좌석 비용" note="단위 만원">
          <MonthsOr tv={tv} values={money.months.map((m) => m.value)} labels={money.months.map((m) => m.month)} font={28} big={96} format={manwon}>
            <VBars values={money.months.map((m) => m.value)} labels={money.months.map((m) => monthLabel(m.month))} colors={C.vio} font={28} format={manwon} />
          </MonthsOr>
        </Card>
      </div>
    </section>
  );
}

function SeatView({ tv }: { tv: Tv }) {
  const seats = seatSum(tv);
  const months = monthTotals(tv, "seat_months");
  return (
    <section style={boardStyle} aria-label="좌석 정리">
      <BoardHead n={4} title="좌석 정리" note="미사용 좌석 · 해제한 좌석 · 새로 안 산 좌석" />
      <div style={kpiRow(4)}>
        <Kpi label="미사용 좌석" value={fmt(seats?.unused ?? null)} unit="개" delta="최근 30일 활동 없음" />
        <Kpi label="해제한 좌석 · 누적" value={fmt(seats?.freed_total ?? null)} unit="개" delta="기록이 쌓인 뒤 전체" />
        <Kpi label="새로 안 산 좌석" value={sinceOr(seats?.reused ?? null, tv.since.reclaim)} unit={seats?.reused == null && tv.since.reclaim ? undefined : "개"} delta="해제 좌석을 신규에게" />
        <Kpi label="지금 좌석" value={fmt(seats?.seats ?? null)} unit="개" delta="두 도구 합" />
      </div>
      <div style={midRow("1.3fr 1fr")}>
        <Card title="좌석은 어디로 가나" note="최근 30일">
          {seats ? (
            <div style={{ flex: 1, display: "flex", alignItems: "center" }}>
              <Waterfall steps={seatSteps(seats)} format={fmt} width={960} height={440} font={30} since={tv.since.reclaim} />
            </div>
          ) : (
            <Waiting font={28}>두 도구 모두 수집 전입니다</Waiting>
          )}
        </Card>
        <Card title="월별 좌석 수" note="두 도구 합">
          {months.values.length ? (
            <MonthsOr tv={tv} values={months.values} labels={months.labels} font={28} big={96}>
              <VBars values={months.values} labels={months.labels.map(monthLabel)} colors={C.vio} font={28} />
            </MonthsOr>
          ) : (
            <Waiting font={28}>수집 전입니다</Waiting>
          )}
        </Card>
      </div>
    </section>
  );
}

export function MoneyBoard({ tv }: { tv: Tv }) {
  return tv.money ? <MoneyView tv={tv} money={tv.money} /> : <SeatView tv={tv} />;
}
