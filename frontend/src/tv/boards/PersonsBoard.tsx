import type { CSSProperties } from "react";
import type { Tv, TvCell, TvPeople } from "../../api/tv";
import { daysAgo } from "../../format";
import { Card, Swatch, Waiting } from "../charts";
import { BoardHead, boardStyle, cellPad, midRow } from "../parts";
import { C, ROTATION_SCALE, fmt, growX, useMotion } from "../theme";

export function peopleRows(people: TvPeople | null | undefined) {
  const p = people ?? null;
  return [
    { name: "최근 7일 안 사용", value: p?.active_within["7"] ?? null, color: C.ok },
    { name: "최근 30일 안 사용", value: p?.active_within["30"] ?? null, color: C.ok },
    { name: "최근 90일 안 사용", value: p?.active_within["90"] ?? null, color: C.ok },
    { name: "90일 넘게 안 씀", value: p?.over_90 ?? null, color: C.bad },
    { name: "기록 없음", value: p?.none ?? null, color: C.other },
  ];
}

export function peopleCount(value: number | null) {
  return value === null ? "-" : `${fmt(value)}명`;
}

export function PeopleBars({
  people,
  font,
  thick,
  gap,
  nameWidth,
  countWidth,
}: {
  people: TvPeople | null | undefined;
  font: number;
  thick: number;
  gap: number;
  nameWidth: number;
  countWidth: number;
}) {
  const motion = useMotion();
  const total = people?.total ?? null;
  const width = (value: number | null) => (total && value !== null ? (value / total) * 100 : 0);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap, flex: 1, justifyContent: "center", minHeight: 0 }}>
      {peopleRows(people).map((row) => (
        <div
          key={row.name}
          data-people-row
          style={{ display: "grid", gridTemplateColumns: `${nameWidth}px 1fr ${countWidth}px`, gap: 16, alignItems: "center", fontSize: font, lineHeight: 1.2 }}
        >
          <span data-people-name style={{ color: C.ink3, whiteSpace: "nowrap" }}>
            {row.name}
          </span>
          <div style={{ height: thick, background: C.track, borderRadius: 7, overflow: "hidden" }}>
            <i data-people-bar style={{ display: "block", height: "100%", width: `${width(row.value)}%`, background: row.color, borderRadius: 7, ...growX(motion) }} />
          </div>
          <b style={{ textAlign: "right", whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>{peopleCount(row.value)}</b>
        </div>
      ))}
    </div>
  );
}

function Status({ cell }: { cell: TvCell | null }) {
  const [dot, text, color] =
    cell === null ? [C.line, "계정 없음", C.ink3] : cell.used ? [C.ok, "사용", C.ink] : [C.bad, "미사용", C.ink];
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 10, color }}>
      <i style={{ width: 16, height: 16, borderRadius: "50%", display: "inline-block", background: dot }} />
      {text}
    </span>
  );
}

const TABLE_ROWS = 5;
const right: CSSProperties = { ...cellPad, textAlign: "right" };
const head: CSSProperties = { ...cellPad, fontSize: 28, color: C.ink3, fontWeight: 500 };

export function PersonsBoard({ tv }: { tv: Tv }) {
  const p = tv.persons;
  const total = p.used + p.unused;
  const last = (cell: TvCell | null) => (cell === null ? "" : daysAgo(cell.last, tv.today));
  return (
    <section style={boardStyle} aria-label="미사용 현황">
      <BoardHead n={5} title="미사용 현황" note="사람마다 두 도구를 쓰나, 이름은 가림" />
      <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 2fr)", gap: 18, flex: "none" }}>
        <Card style={{ justifyContent: "center" }}>
          <div data-testid="people-big" style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <span style={{ fontSize: 28, color: C.ink3, whiteSpace: "nowrap" }}>최근 30일 사용</span>
            <span style={{ display: "flex", alignItems: "baseline", gap: 18, whiteSpace: "nowrap" }}>
              <span style={{ display: "inline-flex", alignItems: "baseline" }}>
                <span style={{ fontSize: ROTATION_SCALE.big, fontWeight: 800, lineHeight: 1.05, fontVariantNumeric: "tabular-nums", letterSpacing: "-.02em" }}>
                  {fmt(tv.people?.active_within["30"] ?? null)}
                </span>
                {tv.people?.active_within["30"] == null ? null : <small style={{ fontSize: 32, fontWeight: 500, color: C.ink3, marginLeft: 6 }}>명</small>}
              </span>
              <span style={{ fontSize: 32, color: C.ink3 }}>전체 {peopleCount(tv.people?.total ?? null)}</span>
            </span>
          </div>
        </Card>
        <Card title="기간별 사용 인원">
          <PeopleBars people={tv.people} font={28} thick={28} gap={16} nameWidth={250} countWidth={110} />
        </Card>
      </div>
      <div style={midRow("1fr")}>
        <Card
          title="사람별 사용 상태"
          note={`미사용인 사람이 위로, 전체 ${fmt(total)}명 중 ${Math.min(TABLE_ROWS, p.rows.length)}명, 전체 목록은 로그인 화면에서`}
        >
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
                </tr>
              </thead>
              <tbody>
                {p.rows.slice(0, TABLE_ROWS).map((row, i) => (
                  <tr key={i}>
                    <td style={{ ...cellPad, fontWeight: 600 }}>{row.name}</td>
                    <td style={cellPad}>
                      <Status cell={row.j} />
                    </td>
                    <td style={{ ...cellPad, color: C.ink3 }}>{last(row.j)}</td>
                    <td style={right}>{row.j ? fmt(row.j.count) : ""}</td>
                    <td style={cellPad}>
                      <Status cell={row.s} />
                    </td>
                    <td style={{ ...cellPad, color: C.ink3 }}>{last(row.s)}</td>
                    <td style={right}>{row.s ? fmt(row.s.count) : ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <Waiting font={28}>아직 사람 기록이 없습니다</Waiting>
          )}
        </Card>
      </div>
    </section>
  );
}
