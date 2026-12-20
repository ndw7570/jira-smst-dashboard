import type { CSSProperties } from "react";
import type { Tv, TvCell } from "../../api/tv";
import { daysAgo } from "../../format";
import { Card, Donut, Kpi, Swatch, Waiting } from "../charts";
import { BoardHead, boardStyle, cellPad, kpiRow, midRow } from "../parts";
import { C, fmt } from "../theme";

function Status({ cell }: { cell: TvCell | null }) {
  const [dot, text, color] =
    cell === null ? [C.line, "계정 없음", C.dim] : cell.used ? [C.ok, "사용", C.ink] : [C.bad, "미사용", C.ink];
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 10, color }}>
      <i style={{ width: 16, height: 16, borderRadius: "50%", display: "inline-block", background: dot }} />
      {text}
    </span>
  );
}

const right: CSSProperties = { ...cellPad, textAlign: "right" };
const head: CSSProperties = { ...cellPad, fontSize: 28, color: C.sub, fontWeight: 500 };

function unitCount(row: { j: TvCell | null; s: TvCell | null }) {
  return (row.j?.units.length ?? 0) + (row.s?.units.length ?? 0);
}

export function PersonsBoard({ tv }: { tv: Tv }) {
  const p = tv.persons;
  const total = p.used + p.unused;
  const last = (cell: TvCell | null) => (cell === null ? "" : daysAgo(cell.last, tv.today));
  return (
    <section style={boardStyle} aria-label="개인별 현황">
      <BoardHead n={5} title="개인별 현황" note="사람마다 두 도구를 쓰나 · 이름은 가림" />
      <div style={kpiRow(4)}>
        <Kpi label="사용" value={fmt(p.used)} unit="명" delta="최근 30일 활동 있음" />
        <Kpi label="미사용" value={fmt(p.unused)} unit="명" delta="최근 30일 활동 없음" />
        <Kpi label="검토 대상 · 90일 넘게" value={fmt(p.review)} unit="명" delta="미사용 중 91일 이상" />
        <div style={{ background: C.card, borderRadius: 20, height: 206, display: "flex", alignItems: "center", justifyContent: "center", gap: 24 }}>
          <Donut
            segments={[
              { value: p.used, color: C.ok },
              { value: p.unused, color: C.bad },
            ]}
            size={150}
            width={20}
          >
            <text x={75} y={86} textAnchor="middle" fontSize={34} fontWeight={800} fill={C.ink}>
              {p.used_rate === null ? "-" : `${p.used_rate}%`}
            </text>
          </Donut>
          <span style={{ fontSize: 28, color: C.sub }}>사용 비율</span>
        </div>
      </div>
      <div style={midRow("1fr")}>
        <Card>
          {p.rows.length ? (
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 30, fontVariantNumeric: "tabular-nums" }}>
              <thead>
                <tr>
                  <th style={head}>이름</th>
                  <th style={head}>
                    <Swatch color={C.jira} /> Jira
                  </th>
                  <th style={head}>최근 활동</th>
                  <th style={{ ...head, textAlign: "right" }}>활동 티켓</th>
                  <th style={head}>
                    <Swatch color={C.ss} /> Smartsheet
                  </th>
                  <th style={head}>최근 활동</th>
                  <th style={{ ...head, textAlign: "right" }}>활동 행</th>
                  <th style={{ ...head, textAlign: "right" }}>맡은 프로젝트</th>
                </tr>
              </thead>
              <tbody>
                {p.rows.slice(0, 7).map((row, i) => (
                  <tr key={i}>
                    <td style={{ ...cellPad, fontWeight: 600 }}>{row.name}</td>
                    <td style={cellPad}>
                      <Status cell={row.j} />
                    </td>
                    <td style={{ ...cellPad, color: C.sub }}>{last(row.j)}</td>
                    <td style={right}>{row.j ? fmt(row.j.count) : ""}</td>
                    <td style={cellPad}>
                      <Status cell={row.s} />
                    </td>
                    <td style={{ ...cellPad, color: C.sub }}>{last(row.s)}</td>
                    <td style={right}>{row.s ? fmt(row.s.count) : ""}</td>
                    <td style={{ ...right, color: C.sub }}>{fmt(unitCount(row))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <Waiting font={28}>아직 사람 기록이 없습니다</Waiting>
          )}
          <div style={{ fontSize: 28, color: C.sub, marginTop: "auto" }}>
            미사용인 사람이 위로 · 전체 {fmt(total)}명 중 {Math.min(7, p.rows.length)}명 · 전체 목록은 로그인 화면에서
          </div>
        </Card>
      </div>
    </section>
  );
}
