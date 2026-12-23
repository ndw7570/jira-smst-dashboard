import type { Tv } from "../../api/tv";
import { CARD_TITLE, Card, Delta, Kpi, Waiting } from "../charts";
import { BoardHead, KINDS, KIND_COLOR, KIND_LABEL, KindTag, ToolTag, boardStyle, cellPad, eventsFrom, fromDay, kpiRow, midRow, periodWord, reasonText, cardTag, seatSum } from "../parts";
import { C, ROTATION_SCALE, SUB_BIG, dayLabel, fmt } from "../theme";
import { EventLine } from "./EventLine";

export function EventStrip({ tv, font, height }: { tv: Tv; font: number; height: number }) {
  const days = fromDay(tv.events.daily, eventsFrom(tv));
  const block = Math.max(8, Math.floor((height - 8) / 3));
  return (
    <div>
      <div style={{ display: "flex", gap: 5, alignItems: "flex-end", height }}>
        {days.map((day) => (
          <div key={day.day} style={{ flex: 1, display: "flex", flexDirection: "column", gap: 3, justifyContent: "flex-end", height: "100%" }}>
            {(["removed", "changed", "added"] as const).map((kind) =>
              day[kind] > 0 ? <i key={kind} style={{ display: "block", height: block - 3, background: KIND_COLOR[kind].bar, borderRadius: 4 }} /> : null,
            )}
          </div>
        ))}
      </div>
      {days.length ? (
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: font, color: C.ink3, marginTop: 6 }}>
          <span>{dayLabel(days[0].day)}</span>
          <span>{dayLabel(days[Math.floor(days.length / 2)].day)}</span>
          <span>{dayLabel(days[days.length - 1].day)}</span>
        </div>
      ) : null}
    </div>
  );
}

const RECENT_ROWS = 5;

function ReclaimLine({ label, value }: { label: string; value: string }) {
  return (
    <span style={{ fontSize: 28, color: C.ink3, whiteSpace: "nowrap" }}>
      {label} <b style={{ color: C.ink, fontWeight: 700 }}>{value}</b>
    </span>
  );
}

function reclaimRow(tv: Tv) {
  const { rate, target } = tv.reclaim_total;
  const lines = [
    rate === null ? null : <ReclaimLine key="rate" label="회수율" value={`${rate}%`} />,
    target === null ? null : <ReclaimLine key="target" label="회수 대상" value={`${fmt(target)}개`} />,
  ].filter((line) => line !== null);
  return lines.length ? <span style={{ display: "inline-flex", gap: 15 }}>{lines}</span> : null;
}

export function EventsBoard({ tv }: { tv: Tv }) {
  const { totals, changed_by_reason, prev, by_tool, recent } = tv.events;
  const reclaimed = tv.reclaim_total.reclaimed;
  return (
    <section style={boardStyle} aria-label="계정 변동">
      <BoardHead n={6} title="계정 변동" />
      <div style={kpiRow(4)}>
        {KINDS.map((kind) => (
          <Kpi
            key={kind}
            label={<KindTag kind={kind} font={28} />}
            value={totals[kind].toLocaleString("ko-KR")}
            unit="건"
            delta={<Delta diff={totals[kind] - prev[kind]} unit="건" goodUp={null} scale={ROTATION_SCALE} suffix={cardTag(tv, tv.period.days)} />}
          />
        ))}
        <Kpi label="회수" value={fmt(reclaimed)} unit={reclaimed === null ? undefined : "개"} delta={reclaimed === null ? null : reclaimRow(tv)} />
      </div>
      <div style={midRow("1.45fr 1fr")}>
        <Card title="계정 변동 흐름" note={periodWord(tv)}>
          <div style={{ flex: 1, display: "flex", alignItems: "center" }}>
            <EventLine
              totals={totals}
              byTool={by_tool}
              reasons={changed_by_reason}
              pool={seatSum(tv)?.seats ?? null}
              width={1000}
              height={440}
              font={32}
              small={28}
              poolFont={SUB_BIG}
            />
          </div>
        </Card>
        <Card title="최근 변동">
          {recent.length ? (
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 28, fontVariantNumeric: "tabular-nums" }}>
              <tbody>
                {recent.slice(0, RECENT_ROWS).map((row, i) => (
                  <tr key={i}>
                    <td style={{ ...cellPad, color: C.ink3 }}>{dayLabel(row.day)}</td>
                    <td style={cellPad}>
                      <ToolTag tool={row.tool} font={28} lineHeight={1.2} />
                    </td>
                    <td style={cellPad}>{row.name}</td>
                    <td style={cellPad}>
                      <KindTag kind={row.kind} font={28} lineHeight={1.2} />
                    </td>
                    <td style={{ ...cellPad, color: C.ink3, width: "100%", maxWidth: 1, overflow: "hidden", textOverflow: "ellipsis" }}>
                      {row.reason ? reasonText(row.reason) : ""}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <Waiting font={28}>{`${periodWord(tv)} 변동이 없습니다`}</Waiting>
          )}
          <div style={{ fontSize: CARD_TITLE, fontWeight: 600, display: "flex", alignItems: "center", gap: 11, margin: "auto 0 9px", paddingTop: 13 }}>
            날짜별 변동
            <span data-testid="strip-legend" style={{ display: "flex", gap: 20, fontSize: 28, color: C.ink3, fontWeight: 400, marginLeft: "auto" }}>
              {KINDS.map((kind) => (
                <span key={kind}>
                  <i style={{ display: "inline-block", width: 18, height: 18, borderRadius: 4, background: KIND_COLOR[kind].bar, marginRight: 9, verticalAlign: -2 }} />
                  {KIND_LABEL[kind]}
                </span>
              ))}
            </span>
          </div>
          <EventStrip tv={tv} font={28} height={44} />
        </Card>
      </div>
    </section>
  );
}
