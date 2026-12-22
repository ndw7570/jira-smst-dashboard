import type { Tv } from "../../api/tv";
import { Card, Delta, Kpi, Waiting } from "../charts";
import { BoardHead, KINDS, KIND_COLOR, KindTag, ToolTag, boardStyle, cellPad, eventsPending, kpiRow, midRow, overall, periodWord, prevWord, reasonText, sinceText } from "../parts";
import { C, ROTATION_SCALE, dayLabel } from "../theme";
import { EventLine } from "./EventLine";

export function EventStrip({ tv, font, height }: { tv: Tv; font: number; height: number }) {
  const days = tv.events.daily;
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

export function EventsBoard({ tv }: { tv: Tv }) {
  const { totals, changed_by_reason, prev, by_tool, recent } = tv.events;
  const pending = eventsPending(tv);
  return (
    <section style={boardStyle} aria-label="변동 현황">
      <BoardHead n={3} title="변동 현황" note="계정이 들어오고, 바뀌고, 나간다" />
      <div style={kpiRow(3)}>
        {KINDS.map((kind) => (
          <Kpi
            key={kind}
            label={<KindTag kind={kind} font={28} />}
            value={totals[kind].toLocaleString("ko-KR")}
            unit="건"
            delta={<Delta diff={totals[kind] - prev[kind]} unit="건" goodUp={null} scale={ROTATION_SCALE} suffix={prevWord(tv)} />}
          />
        ))}
      </div>
      <div style={midRow("1.45fr 1fr")}>
        <Card title="계정 업무 흐름" note={pending ? sinceText(pending) : "칸 높이 = 건수"}>
          <div style={{ flex: 1, display: "flex", alignItems: "center" }}>
            <EventLine totals={totals} byTool={by_tool} reasons={changed_by_reason} pool={overall(tv)?.accounts ?? null} width={1000} height={440} font={32} small={28} />
          </div>
        </Card>
        <Card title="최근 변동" note="이름은 가림">
          {recent.length ? (
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 28, fontVariantNumeric: "tabular-nums" }}>
              <tbody>
                {recent.map((row, i) => (
                  <tr key={i}>
                    <td style={{ ...cellPad, color: C.ink3 }}>{dayLabel(row.day)}</td>
                    <td style={cellPad}>
                      <ToolTag tool={row.tool} font={28} />
                    </td>
                    <td style={cellPad}>{row.name}</td>
                    <td style={cellPad}>
                      <KindTag kind={row.kind} font={28} />
                    </td>
                    <td style={{ ...cellPad, color: C.ink3, width: "100%", maxWidth: 1, overflow: "hidden", textOverflow: "ellipsis" }}>
                      {row.reason ? reasonText(row.reason) : ""}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <Waiting font={28}>{pending ? sinceText(pending) : `${periodWord(tv)} 변동이 없습니다`}</Waiting>
          )}
          <div style={{ fontSize: 30, fontWeight: 600, display: "flex", alignItems: "center", gap: 12, margin: "auto 0 10px", paddingTop: 14 }}>
            날짜별 변동
            <span style={{ fontSize: 28, color: C.ink3, fontWeight: 400, marginLeft: "auto" }}>초록 생성, 노랑 수정, 빨강 삭제</span>
          </div>
          <EventStrip tv={tv} font={28} height={48} />
        </Card>
      </div>
    </section>
  );
}
