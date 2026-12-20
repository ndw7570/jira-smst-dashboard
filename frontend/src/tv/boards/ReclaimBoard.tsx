import type { Tv } from "../../api/tv";
import { Card, Kpi, Spark, VBars, Waiting } from "../charts";
import { BoardHead, MonthsOr, ToolTag, boardStyle, cellPad, kpiRow, midRow, monthTotals, reasonText, sinceOr, sinceText } from "../parts";
import { C, dayLabel, fmt, monthLabel } from "../theme";

export function ReclaimFlow({ tv, width, height, font }: { tv: Tv; width: number; height: number; font: number }) {
  const { target, reclaimed, remaining, new: fresh } = tv.reclaim_total;
  if (target === null || reclaimed === null || remaining === null) {
    return <Waiting font={font}>{tv.since.reclaim ? sinceText(tv.since.reclaim) : "직전 30일 기록이 쌓이면 보입니다"}</Waiting>;
  }
  const freshCount = fresh ?? 0;
  const span = Math.max(1, target, reclaimed + remaining);
  const scale = (width * 0.72) / span;
  const barH = Math.round(height * 0.18);
  const topY = font + 14;
  const lowLabelY = topY + barH + font + 16;
  const lowY = lowLabelY + 14;
  const rw = reclaimed * scale;
  const remX = 20 + rw + (rw > 0 ? 8 : 0);
  const remW = Math.max(0, remaining * scale - (rw > 0 ? 8 : 0));
  const freshX = 20 + span * scale + 30;
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} data-testid="reclaim-flow" style={{ flex: "none" }}>
      <text x={20} y={font} fontSize={font} fill={C.sub}>
        직전 30일 미사용 = 회수 대상
      </text>
      <rect x={20} y={topY} width={Math.max(4, target * scale)} height={barH} rx={12} fill={C.rest} />
      <text x={20 + Math.max(4, target * scale) / 2} y={topY + barH / 2 + font * 0.45} textAnchor="middle" fontSize={font * 1.2} fontWeight={800} fill={C.ink}>
        {fmt(target)}명
      </text>
      <text x={20} y={lowLabelY} fontSize={font} fill={C.sub}>
        최근 30일에
      </text>
      {rw > 0 ? <rect x={20} y={lowY} width={rw} height={barH} rx={12} fill={C.ok} /> : null}
      {remW > 0 ? <rect x={remX} y={lowY} width={remW} height={barH} rx={12} fill={C.bad} /> : null}
      {freshCount > 0 ? <rect x={freshX} y={lowY} width={Math.min(freshCount * scale, width - freshX - 10)} height={barH} rx={12} fill={C.jira} /> : null}
      <text x={20} y={lowY + barH + font + 10} fontSize={font} fill={C.okSoft} fontWeight={700}>
        회수 {fmt(reclaimed)}
      </text>
      <text x={remX + remW} y={lowY + barH + font + 10} textAnchor="end" fontSize={font} fill={C.badSoft} fontWeight={700}>
        남은 대상 {fmt(remaining)}
      </text>
      <text x={freshX} y={lowY + barH + font + 10} fontSize={font} fill={C.jiraSoft} fontWeight={700}>
        신규 {fmt(fresh)}
      </text>
    </svg>
  );
}

export function ReclaimBoard({ tv }: { tv: Tv }) {
  const r = tv.reclaim_total;
  const months = monthTotals(tv, "reclaimed_months");
  const since = tv.since.reclaim;
  const unit = (value: number | null, text: string) => (value === null && since ? "부터" : text);
  return (
    <section style={boardStyle} aria-label="회수 목록">
      <BoardHead n={6} title="회수 목록" note="안 쓰던 좌석을 얼마나 거둬들였나 · 이름은 가림" />
      <div style={kpiRow(4)}>
        <Kpi label="회수 대상" value={sinceOr(r.target, since)} unit={unit(r.target, "명")} delta="직전 30일 미사용" />
        <Kpi label="회수" value={sinceOr(r.reclaimed, since)} unit={unit(r.reclaimed, "명")} delta="지금 좌석 목록에 없음" />
        <Kpi label="남은 대상" value={sinceOr(r.remaining, since)} unit={unit(r.remaining, "명")} delta="아직 좌석을 쥐고 있음" />
        <Kpi
          label="회수율"
          value={sinceOr(r.rate, since, (v) => (v === null ? "-" : String(v)))}
          unit={unit(r.rate, "%")}
          delta="회수 ÷ 회수 대상"
          spark={months.values.length ? <Spark values={months.values.map((v) => v ?? 0)} color={C.ok} /> : undefined}
        />
      </div>
      <div style={midRow("1.2fr 1fr")}>
        <Card title="회수 대상 → 회수 · 남은 대상" note="막대 길이 = 사람 수">
          <div style={{ height: 250, display: "flex" }}>
            <ReclaimFlow tv={tv} width={920} height={250} font={28} />
          </div>
          <div style={{ fontSize: 30, fontWeight: 600, display: "flex", alignItems: "center", margin: "4px 0 6px" }}>
            월별 회수
            <span style={{ fontSize: 28, color: C.sub, fontWeight: 400, marginLeft: "auto" }}>두 도구 합</span>
          </div>
          <div style={{ flex: 1, minHeight: 0, display: "flex" }}>
            {months.values.length ? (
              <MonthsOr tv={tv} values={months.values} labels={months.labels} font={28} big={72}>
                <VBars values={months.values} labels={months.labels.map(monthLabel)} colors={C.ok} font={28} />
              </MonthsOr>
            ) : (
              <Waiting font={28}>수집 전입니다</Waiting>
            )}
          </div>
        </Card>
        <Card title="회수된 계정" note={`최근 ${tv.reclaimed_list.length}건`}>
          {tv.reclaimed_list.length ? (
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 30, fontVariantNumeric: "tabular-nums" }}>
              <tbody>
                {tv.reclaimed_list.map((row, i) => (
                  <tr key={i}>
                    <td style={{ ...cellPad, color: C.sub }}>{row.day ? dayLabel(row.day) : "-"}</td>
                    <td style={cellPad}>
                      <ToolTag tool={row.tool} font={28} />
                    </td>
                    <td style={cellPad}>{row.name}</td>
                    <td style={{ ...cellPad, color: C.sub, width: "100%" }}>{row.reason ? reasonText(row.reason) : ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <Waiting font={28}>{since ? sinceText(since) : "최근 회수된 계정이 없습니다"}</Waiting>
          )}
          <div style={{ fontSize: 28, color: C.sub, marginTop: "auto" }}>회수 = 회수 대상 중 지금 좌석 목록에 없는 계정</div>
        </Card>
      </div>
    </section>
  );
}
