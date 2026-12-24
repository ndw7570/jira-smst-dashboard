import type { ReactNode } from "react";
import type { Tv } from "../../api/tv";
import { Card, Kpi, RatioLines, VBars, Waiting } from "../charts";
import { BoardHead, boardStyle, kpiRow, midRow, monthSlots, seatSum, unusedRates } from "../parts";
import { C, TOOL_COLOR, TOOL_LABEL, TOOLS, fmt, monthLabel } from "../theme";

export function ToolLegend({ font, dot, gap }: { font: number; dot: number; gap: number }) {
  return (
    <span data-testid="tool-legend" style={{ fontSize: font, color: C.ink3, whiteSpace: "nowrap", display: "inline-flex", gap }}>
      {TOOLS.map((tool) => (
        <span key={tool} style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
          <i style={{ width: dot, height: dot, borderRadius: "50%", display: "inline-block", background: TOOL_COLOR[tool], flex: "none" }} />
          {TOOL_LABEL[tool]}
        </span>
      ))}
    </span>
  );
}

export function Pair({ label, value }: { label: string; value: string }) {
  return (
    <span style={{ fontSize: 28, color: C.ink3, whiteSpace: "nowrap" }}>
      {label} <b style={{ color: C.ink, fontWeight: 700 }}>{value}</b>
    </span>
  );
}

export function pairs(items: ReactNode[]) {
  return items.length ? <span style={{ display: "inline-flex", gap: 15 }}>{items}</span> : null;
}

export function TrendBoard({ tv, n }: { tv: Tv; n: number }) {
  const seats = seatSum(tv);
  const reused = seats?.reused ?? null;
  const fresh = tv.reclaim_total.new;
  const months = monthSlots(tv, "seat_months");
  const labels = months.map((m) => monthLabel(m.month));
  const unit = (value: number | null) => (value === null ? undefined : "개");
  const byTool = TOOLS.flatMap((tool) => {
    const s = tv.seats[tool];
    return s ? [<Pair key={tool} label={TOOL_LABEL[tool]} value={fmt(s.seats)} />] : [];
  });
  const rates = TOOLS.filter((tool) => tv.tools[tool] !== null).map((tool) => ({ key: tool, color: TOOL_COLOR[tool], values: unusedRates(tv, tool) }));
  return (
    <section style={boardStyle} aria-label="계정 추이">
      <BoardHead n={n} title="계정 추이" />
      <div style={kpiRow(3)}>
        <Kpi label="보유 계정" value={fmt(seats?.seats ?? null)} unit={unit(seats?.seats ?? null)} delta={pairs(byTool)} />
        <Kpi label="누적 해제 계정" value={fmt(seats?.freed_total ?? null)} unit={unit(seats?.freed_total ?? null)} delta={null} />
        <Kpi
          label="재사용 계정"
          value={fmt(reused)}
          unit={unit(reused)}
          delta={reused === null || fresh === null ? null : pairs([<Pair key="new" label="신규" value={`${fmt(fresh)}개`} />])}
        />
      </div>
      <div style={midRow("1fr 1fr")}>
        <Card title="월별 계정 수" note={<ToolLegend font={28} dot={16} gap={20} />}>
          {months.some((m) => m.value !== null) ? (
            <div style={{ flex: 1, minHeight: 0, display: "flex" }}>
              <VBars values={months.map((m) => m.value)} labels={labels} colors={C.jira} font={28} stacks={months.map((m) => m.pieces)} barWidth="62%" />
            </div>
          ) : (
            <Waiting font={28}>-</Waiting>
          )}
        </Card>
        <Card title="월별 미사용 계정 비율" note="미사용 ÷ 보유, %">
          {rates.some((series) => series.values.some((v) => v !== null)) ? (
            <div style={{ flex: 1, minHeight: 0, display: "flex" }}>
              <RatioLines series={rates} labels={labels} font={28} />
            </div>
          ) : (
            <Waiting font={28}>-</Waiting>
          )}
        </Card>
      </div>
    </section>
  );
}
