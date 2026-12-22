import type { Tv } from "../../api/tv";
import { CARD_TITLE, Card, Kpi, Spark, VBars, Waiting } from "../charts";
import { BoardHead, ToolDot, boardStyle, cellPad, kpiRow, midRow, monthTotals, reasonText } from "../parts";
import { C, TOOL_LABEL, dayLabel, fmt, monthLabel } from "../theme";

export function ReclaimSplit({ tv }: { tv: Tv }) {
  const { reclaimed, remaining } = tv.reclaim_total;
  if (reclaimed === null || remaining === null) {
    return <Waiting font={28}>-</Waiting>;
  }
  const parts = [
    { key: "reclaimed", label: "회수", value: reclaimed, color: C.ok },
    { key: "remaining", label: "남은 대상", value: remaining, color: C.bad },
  ].filter((part) => part.value > 0);
  return (
    <div
      data-testid="reclaim-split"
      style={{ display: "flex", height: 66, borderRadius: 13, overflow: "hidden", fontSize: 32, fontWeight: 700, color: C.page, background: C.track }}
    >
      {parts.map((part) => (
        <div key={part.key} style={{ flex: part.value, background: part.color, display: "flex", alignItems: "center", paddingLeft: 20, whiteSpace: "nowrap" }}>
          {part.label} {fmt(part.value)}
        </div>
      ))}
    </div>
  );
}

function listNote(tv: Tv) {
  const shown = tv.reclaimed_list.length;
  const reclaimed = tv.reclaim_total.reclaimed;
  return reclaimed !== null && reclaimed > shown ? `최근 ${fmt(reclaimed)}개 가운데 ${shown}개` : `최근 ${shown}개`;
}

export function ReclaimBoard({ tv }: { tv: Tv }) {
  const r = tv.reclaim_total;
  const months = monthTotals(tv, "reclaimed_months");
  const unit = (value: number | null, text: string) => (value === null ? undefined : text);
  return (
    <section style={boardStyle} aria-label="회수 목록">
      <BoardHead n={6} title="회수 목록" />
      <div style={kpiRow(3)}>
        <Kpi label="회수 대상" value={fmt(r.target)} unit={unit(r.target, "개")} />
        <Kpi label="회수" value={fmt(r.reclaimed)} unit={unit(r.reclaimed, "개")} />
        <Kpi
          label="회수율"
          value={r.rate === null ? "-" : String(r.rate)}
          unit={unit(r.rate, "%")}
          spark={r.rate !== null && months.length ? <Spark values={months.map((m) => m.value)} color={C.ok} /> : undefined}
        />
      </div>
      <div style={midRow("1.2fr 1fr")}>
        <Card title="회수 대상 → 회수, 남은 대상" note={r.new === null ? "신규 -" : `신규 ${fmt(r.new)}개`}>
          <div style={{ height: 230, display: "flex", flexDirection: "column", justifyContent: "center" }}>
            <ReclaimSplit tv={tv} />
          </div>
          <div style={{ fontSize: CARD_TITLE, fontWeight: 600, display: "flex", alignItems: "center", margin: "4px 0 6px" }}>
            월별 회수
          </div>
          <div style={{ flex: 1, minHeight: 0, display: "flex" }}>
            {months.length ? (
              <VBars values={months.map((m) => m.value)} labels={months.map((m) => monthLabel(m.month))} colors={C.ok} font={28} />
            ) : (
              <Waiting font={28}>-</Waiting>
            )}
          </div>
        </Card>
        <Card title="회수된 계정" note={listNote(tv)}>
          {tv.reclaimed_list.length ? (
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 30, fontVariantNumeric: "tabular-nums" }}>
              <tbody>
                {tv.reclaimed_list.map((row, i) => (
                  <tr key={i}>
                    <td style={{ ...cellPad, color: C.ink3 }}>{row.day ? dayLabel(row.day) : "-"}</td>
                    <td style={{ ...cellPad, color: C.ink }}>
                      <ToolDot tool={row.tool} size={18} />
                      {TOOL_LABEL[row.tool]}
                    </td>
                    <td style={cellPad}>{row.name}</td>
                    <td style={{ ...cellPad, color: C.ink3, width: "100%" }}>{row.reason ? reasonText(row.reason) : ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <Waiting font={28}>최근 회수된 계정이 없습니다</Waiting>
          )}
        </Card>
      </div>
    </section>
  );
}
