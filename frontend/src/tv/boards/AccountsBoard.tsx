import { Fragment } from "react";
import type { Tv, TvToolKey } from "../../api/tv";
import { Card, Donut, Gauge, Legend, VBars, Waiting } from "../charts";
import { BoardHead, MONTH_SLOTS, boardStyle, midRow, overall, toolMonthSlots } from "../parts";
import { C, ROTATION_SCALE, SUB_BIG, TOOL_COLOR, TOOL_LABEL, TOOLS, fmt, monthLabel } from "../theme";

function ratio(part: number, whole: number) {
  return whole > 0 ? part / whole : null;
}

function rateText(rate: number | null) {
  return rate === null ? "-" : `${rate}%`;
}

function Change({ diff, goodUp }: { diff: number; goodUp: boolean }) {
  const color = diff === 0 ? C.ink3 : diff > 0 === goodUp ? C.okInk : C.badInk;
  return (
    <span data-change style={{ color, whiteSpace: "nowrap" }}>
      {diff === 0 ? "같음" : `${diff > 0 ? "▲" : "▼"} ${Math.abs(diff)}개`}
    </span>
  );
}

function ToolSeats({ tv, tool }: { tv: Tv; tool: TvToolKey }) {
  const data = tv.tools[tool];
  if (!data) {
    return <Waiting font={28}>{TOOL_LABEL[tool]} 수집 전, 첫 수집이 끝나면 채워집니다</Waiting>;
  }
  const color = TOOL_COLOR[tool];
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 22, flex: 1 }}>
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6, flex: "none" }}>
        <Gauge ratio={ratio(data.used, data.accounts)} color={color} size={200} width={18} big={rateText(data.used_rate)} bigSize={SUB_BIG} />
        <span style={{ fontSize: 28, color: C.ink3 }}>
          {TOOL_LABEL[tool]} 계정 {fmt(data.accounts)}
        </span>
      </div>
      <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 7 }}>
        <div style={{ display: "flex", justifyContent: "flex-start", gap: 59, fontSize: 28, color: C.ink3 }}>
          {(
            [
              ["사용", data.used, <Change key="d" diff={data.used - data.prev.used} goodUp />],
              ["미사용", data.unused, <Change key="d" diff={data.unused - data.prev.unused} goodUp={false} />],
            ] as const
          ).map(([label, value, change]) => (
            <span key={label} style={{ display: "flex", flexDirection: "column" }}>
              {label}
              <b style={{ color: C.ink, fontSize: SUB_BIG, lineHeight: 1.1 }}>{fmt(value)}</b>
              {change}
            </span>
          ))}
        </div>
        {data.accounts_note ? <div style={{ fontSize: 28, color: C.warnInk }}>{data.accounts_note}</div> : null}
      </div>
    </div>
  );
}

function ToolTitle({ tool, text }: { tool: TvToolKey; text: string }) {
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 10 }}>
      <i style={{ width: 18, height: 18, borderRadius: "50%", display: "inline-block", background: TOOL_COLOR[tool], flex: "none" }} />
      {TOOL_LABEL[tool]} {text}
    </span>
  );
}

function ToolMonths({ tv, tool }: { tv: Tv; tool: TvToolKey }) {
  const data = tv.tools[tool];
  const months = data ? toolMonthSlots(data.seat_months) : [];
  return (
    <Card title={`${TOOL_LABEL[tool]} 월별 계정 수`} note={`최근 ${MONTH_SLOTS}개월`}>
      {months.some((m) => m.value !== null) ? (
        <div style={{ flex: 1, minHeight: 0, display: "flex" }}>
          <VBars values={months.map((m) => m.value)} labels={months.map((m) => monthLabel(m.month))} colors={TOOL_COLOR[tool]} font={28} barWidth="60%" />
        </div>
      ) : (
        <Waiting font={28}>-</Waiting>
      )}
    </Card>
  );
}

export function AccountsBoard({ tv, n }: { tv: Tv; n: number }) {
  const all = overall(tv);
  const segments = [
    { value: tv.tools.jira?.used ?? 0, color: C.jira },
    { value: tv.tools.smartsheet?.used ?? 0, color: C.ss },
    { value: all?.unused ?? 0, color: C.other },
  ];
  return (
    <section style={boardStyle} aria-label="계정 현황">
      <BoardHead n={n} title="계정 현황" />
      <div style={{ ...midRow("405px 1fr 1.15fr"), gridTemplateRows: "1fr 1fr" }}>
        <Card title="전체 계정 사용률" style={{ alignItems: "center", gridRow: "span 2" }}>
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
            <Waiting font={28}>수집 전입니다</Waiting>
          )}
        </Card>
        {TOOLS.map((tool) => (
          <Fragment key={tool}>
            <Card title={<ToolTitle tool={tool} text="사용률" />}>
              <div style={{ flex: 1, display: "flex", alignItems: "center", minHeight: 0 }}>
                <ToolSeats tv={tv} tool={tool} />
              </div>
            </Card>
            <ToolMonths tv={tv} tool={tool} />
          </Fragment>
        ))}
      </div>
    </section>
  );
}
