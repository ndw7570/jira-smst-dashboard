import type { Tv, TvToolKey } from "../../api/tv";
import { Card, Donut, Gauge, Legend, VBars, Waiting } from "../charts";
import { BoardHead, boardStyle, midRow, monthStacks, overall } from "../parts";
import { C, ROTATION_SCALE, SUB_BIG, TOOL_COLOR, TOOL_LABEL, fmt, growX, monthLabel, useMotion } from "../theme";

function ratio(part: number, whole: number) {
  return whole > 0 ? part / whole : null;
}

function rateText(rate: number | null) {
  return rate === null ? "-" : `${rate}%`;
}

function Change({ diff, goodUp }: { diff: number | null; goodUp: boolean }) {
  if (diff === null) return <span data-change>{"\u00a0"}</span>;
  const color = diff === 0 ? C.ink3 : diff > 0 === goodUp ? C.okInk : C.badInk;
  return (
    <span data-change style={{ color, whiteSpace: "nowrap" }}>
      {diff === 0 ? "같음" : `${diff > 0 ? "▲" : "▼"} ${Math.abs(diff)}명`}
    </span>
  );
}

function ToolSeats({ tv, tool }: { tv: Tv; tool: TvToolKey }) {
  const motion = useMotion();
  const data = tv.tools[tool];
  if (!data) {
    return <Waiting font={28}>{TOOL_LABEL[tool]} 수집 전, 첫 수집이 끝나면 채워집니다</Waiting>;
  }
  const color = TOOL_COLOR[tool];
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 22, flex: 1 }}>
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6, flex: "none" }}>
        <Gauge ratio={ratio(data.used, data.accounts)} color={color} size={200} width={18} big={rateText(data.used_rate)} bigSize={SUB_BIG} />
        <span style={{ fontSize: 28, color: C.ink3 }}>{TOOL_LABEL[tool]}</span>
      </div>
      <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 7 }}>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 28, color: C.ink3 }}>
          {(
            [
              ["사용", data.used, <Change key="d" diff={data.used - data.prev.used} goodUp />],
              ["미사용", data.unused, <Change key="d" diff={data.unused - data.prev.unused} goodUp={false} />],
              ["계정", data.accounts, <Change key="d" diff={null} goodUp />],
            ] as const
          ).map(([label, value, change]) => (
            <span key={label} style={{ display: "flex", flexDirection: "column" }}>
              {label}
              <b style={{ color: C.ink, fontSize: SUB_BIG, lineHeight: 1.1 }}>{fmt(value)}</b>
              {change}
            </span>
          ))}
        </div>
        <div style={{ display: "flex", height: 34, borderRadius: 10, overflow: "hidden", gap: 3, background: C.track }}>
          <i style={{ width: `${(ratio(data.used, data.accounts) ?? 0) * 100}%`, background: color, ...growX(motion) }} />
          <i style={{ width: `${(ratio(data.unused, data.accounts) ?? 0) * 100}%`, background: C.inkFaint, ...growX(motion) }} />
        </div>
        {data.accounts_note ? <div style={{ fontSize: 28, color: C.warnInk }}>{data.accounts_note}</div> : null}
      </div>
    </div>
  );
}

export function AccountsBoard({ tv }: { tv: Tv }) {
  const all = overall(tv);
  const segments = [
    { value: tv.tools.jira?.used ?? 0, color: C.jira },
    { value: tv.tools.smartsheet?.used ?? 0, color: C.ss },
    { value: all?.unused ?? 0, color: C.other },
  ];
  const months = monthStacks(tv, "seat_months");
  const labels = months.map((m) => monthLabel(m.month));
  return (
    <section style={boardStyle} aria-label="이용자 현황">
      <BoardHead n={1} title="이용자 현황" note="계정 중 몇 명이 쓰고 있나" />
      <div style={midRow("405px 1fr 1fr")}>
        <Card title="두 도구 사용률" style={{ alignItems: "center" }}>
          {all ? (
            <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 22 }}>
              <Donut segments={segments} size={320} width={36}>
                <text x={160} y={188} textAnchor="middle" fontSize={ROTATION_SCALE.big} fontWeight={800} fill={C.ink}>
                  {rateText(all.used_rate)}
                </text>
              </Donut>
              <span style={{ fontSize: 28, color: C.ink3 }}>
                {fmt(all.used)} / {fmt(all.accounts)} 계정 사용
              </span>
              <Legend
                font={28}
                column
                items={[
                  { label: "Jira 사용", color: C.jira },
                  { label: "Smartsheet 사용", color: C.ss },
                  { label: "미사용", color: C.other },
                ]}
              />
            </div>
          ) : (
            <Waiting font={28}>두 도구 모두 수집 전입니다</Waiting>
          )}
        </Card>
        <Card title="도구별 계정 구성">
          <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 29, justifyContent: "center" }}>
            <ToolSeats tv={tv} tool="jira" />
            <ToolSeats tv={tv} tool="smartsheet" />
          </div>
        </Card>
        <Card title="월별 계정 수" note={labels.length ? `${labels[0]} → ${labels[labels.length - 1]}` : undefined}>
          {months.length ? (
            <div style={{ flex: 1, minHeight: 0, display: "flex" }}>
              <VBars values={months.map((m) => m.value)} labels={labels} colors={C.jira} font={28} stacks={months.map((m) => m.pieces)} />
            </div>
          ) : (
            <Waiting font={28}>-</Waiting>
          )}
        </Card>
      </div>
    </section>
  );
}
