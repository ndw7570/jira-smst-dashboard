import type { CSSProperties } from "react";
import type { Tv, TvToolKey } from "../../api/tv";
import { Card, Gauge, Kpi, Waiting } from "../charts";
import { BoardHead, boardStyle, kpiRow, midRow, periodWord } from "../parts";
import { C, TOOL_COLOR, TOOL_LABEL, TOOLS, fmt } from "../theme";
import { Pair, pairs } from "./TrendBoard";

const TOP_ROWS = 5;
const UNIT_WORD: Record<TvToolKey, string> = { jira: "Jira 프로젝트", smartsheet: "Smartsheet 시트" };

export function RoundDot({ tool, size, style }: { tool: TvToolKey; size: number; style?: CSSProperties }) {
  return <i style={{ width: size, height: size, borderRadius: "50%", display: "inline-block", background: TOOL_COLOR[tool], flex: "none", ...style }} />;
}

function activeRate(tv: Tv, tool: TvToolKey) {
  const units = tv.tools[tool]?.units ?? null;
  return units && units.total > 0 ? units.active / units.total : null;
}

interface WingSize {
  name: number;
  value: number;
  bar: number;
  radius: number;
  scale: number;
  rank: number;
  middle: number;
}

export const WING_ROTATION: WingSize = { name: 28, value: 32, bar: 30, radius: 10, scale: 78, rank: 48, middle: 76 };
export const WING_ALL: WingSize = { name: 22, value: 22, bar: 14, radius: 5, scale: 100, rank: 0, middle: 44 };

function Wing({ tool, name, value, max, size }: { tool: TvToolKey; name: string; value: number; max: number; size: WingSize }) {
  const left = tool === "jira";
  const r = size.radius;
  const bar = (
    <i
      data-wing-bar
      style={{
        display: "block",
        flex: "none",
        height: size.bar,
        width: `${(value / max) * size.scale}%`,
        minWidth: 6,
        background: TOOL_COLOR[tool],
        borderRadius: left ? `${r}px 0 0 ${r}px` : `0 ${r}px ${r}px 0`,
      }}
    />
  );
  const number = <b style={{ fontSize: size.value, lineHeight: 1.1, fontVariantNumeric: "tabular-nums", flex: "none" }}>{fmt(value)}</b>;
  const label = (
    <span
      data-wing-name
      style={{ fontSize: size.name, color: C.ink, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", minWidth: 0, lineHeight: 1.2 }}
    >
      {name}
    </span>
  );
  const align = left ? "flex-end" : "flex-start";
  if (size.rank) {
    return (
      <div data-wing={tool} style={{ display: "flex", flexDirection: "column", alignItems: align, gap: 2, minWidth: 0 }}>
        {label}
        <div style={{ display: "flex", alignItems: "center", justifyContent: align, gap: 14, width: "100%" }}>
          {left ? number : bar}
          {left ? bar : number}
        </div>
      </div>
    );
  }
  return (
    <div data-wing={tool} style={{ display: "flex", flexDirection: "column", alignItems: align, gap: 4, minWidth: 0 }}>
      <div style={{ display: "flex", gap: 10, fontSize: size.name, maxWidth: "100%", justifyContent: align }}>
        {left ? number : label}
        {left ? label : number}
      </div>
      <div style={{ width: "100%", display: "flex", justifyContent: align }}>{bar}</div>
    </div>
  );
}

function Rank({ n, size }: { n: number; size: WingSize }) {
  if (size.rank) {
    return (
      <span
        data-rank
        style={{
          width: size.rank,
          height: size.rank,
          borderRadius: "50%",
          background: C.track,
          color: C.ink,
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          fontSize: 28,
          fontWeight: 700,
          justifySelf: "center",
          alignSelf: "end",
          marginBottom: -4,
        }}
      >
        {n}
      </span>
    );
  }
  return (
    <span data-rank style={{ fontSize: size.name, fontWeight: 700, textAlign: "center", color: C.ink3 }}>
      {n}
    </span>
  );
}

export function Butterfly({ tv, size }: { tv: Tv; size: WingSize }) {
  const tops = Object.fromEntries(TOOLS.map((tool) => [tool, (tv.tools[tool]?.top ?? []).slice(0, TOP_ROWS)])) as Record<TvToolKey, { id: string; name: string; value: number }[]>;
  const count = Math.max(tops.jira.length, tops.smartsheet.length);
  if (count === 0) return <Waiting font={size.name}>-</Waiting>;
  const max = Math.max(1, ...TOOLS.flatMap((tool) => tops[tool].map((row) => row.value)));
  const columns = `1fr ${size.middle}px 1fr`;
  const dot = size.rank ? 16 : 14;
  const head: CSSProperties = { fontSize: size.name, color: C.ink3, whiteSpace: "nowrap", display: "flex", alignItems: "center", gap: size.rank ? 8 : 7 };
  return (
    <>
      <div style={{ display: "grid", gridTemplateColumns: columns, alignItems: "center", margin: size.rank ? "0 0 4px" : "4px 0 6px", width: "100%" }}>
        <span style={{ ...head, justifyContent: "flex-end" }}>
          {UNIT_WORD.jira}
          <RoundDot tool="jira" size={dot} />
        </span>
        <span />
        <span style={head}>
          <RoundDot tool="smartsheet" size={dot} />
          {UNIT_WORD.smartsheet}
        </span>
      </div>
      <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column", justifyContent: size.rank ? "space-evenly" : "space-around" }}>
        {Array.from({ length: count }, (_, i) => (
          <div key={i} style={{ display: "grid", gridTemplateColumns: columns, alignItems: "end" }}>
            {TOOLS.map((tool, side) => {
              const row = tops[tool][i];
              const wing = row ? <Wing key={tool} tool={tool} name={row.name} value={row.value} max={max} size={size} /> : <span key={tool} />;
              return side === 0 ? [wing, <Rank key="rank" n={i + 1} size={size} />] : wing;
            })}
          </div>
        ))}
      </div>
    </>
  );
}

function ActiveRing({ tv, tool }: { tv: Tv; tool: TvToolKey }) {
  const rate = activeRate(tv, tool);
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 26, flex: 1, minHeight: 0 }}>
      <Gauge ratio={rate} color={TOOL_COLOR[tool]} size={200} width={26} big={rate === null ? "-" : `${Math.round(rate * 100)}%`} bigSize={52} />
      <span style={{ fontSize: 28, color: C.ink3, whiteSpace: "nowrap", display: "inline-flex", alignItems: "center", gap: 8 }}>
        <RoundDot tool={tool} size={16} />
        {UNIT_WORD[tool]}
      </span>
    </div>
  );
}

function ToolLabel({ tool, text }: { tool: TvToolKey; text: string }) {
  return (
    <>
      <RoundDot tool={tool} size={16} />
      {text}
    </>
  );
}

export function TopProjectsBoard({ tv, n }: { tv: Tv; n: number }) {
  const units = (tool: TvToolKey) => tv.tools[tool]?.units ?? null;
  const present = TOOLS.filter((tool) => units(tool) !== null);
  const inactive = present.length ? present.reduce((sum, tool) => sum + units(tool)!.total - units(tool)!.active, 0) : null;
  const unit = (value: number | null) => (value === null ? undefined : "개");
  return (
    <section style={boardStyle} aria-label="활동 상위 프로젝트">
      <BoardHead n={n} title="활동 상위 프로젝트" />
      <div style={kpiRow(3)}>
        {TOOLS.map((tool) => {
          const u = units(tool);
          return (
            <Kpi
              key={tool}
              label={<ToolLabel tool={tool} text={`활성 ${UNIT_WORD[tool]}`} />}
              value={fmt(u?.active ?? null)}
              unit={unit(u?.active ?? null)}
              delta={u ? <Pair label="전체" value={`${fmt(u.total)}개`} /> : null}
            />
          );
        })}
        <Kpi
          label="비활성 프로젝트"
          value={fmt(inactive)}
          unit={unit(inactive)}
          delta={pairs(present.map((tool) => <Pair key={tool} label={TOOL_LABEL[tool]} value={fmt(units(tool)!.total - units(tool)!.active)} />))}
        />
      </div>
      <div style={midRow("0.62fr 1.38fr")}>
        <Card title="활성 비율">
          <div style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "space-evenly", minHeight: 0 }}>
            {TOOLS.map((tool) => (
              <ActiveRing key={tool} tv={tv} tool={tool} />
            ))}
          </div>
        </Card>
        <Card title="활동 상위 5" note={periodWord(tv)}>
          <Butterfly tv={tv} size={WING_ROTATION} />
        </Card>
      </div>
    </section>
  );
}
