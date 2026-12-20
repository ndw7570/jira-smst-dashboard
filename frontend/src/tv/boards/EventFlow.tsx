import type { KindCounts, TvToolKey } from "../../api/tv";
import { KIND_COLOR, KIND_LABEL, byToolText } from "../parts";
import { C, fmt } from "../theme";

const halo = { stroke: C.surface, strokeWidth: 8, strokeLinejoin: "round", paintOrder: "stroke" } as const;

function ribbon(x1: number, y1: number, h1: number, x2: number, y2: number, h2: number, color: string) {
  const mx = (x1 + x2) / 2;
  return (
    <path
      d={`M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2} L${x2},${y2 + h2} C${mx},${y2 + h2} ${mx},${y1 + h1} ${x1},${y1 + h1} Z`}
      fill={color}
      opacity={0.55}
    />
  );
}

export function EventFlow({
  totals,
  byTool,
  pool,
  width,
  height,
  font,
  small,
}: {
  totals: KindCounts;
  byTool: Record<TvToolKey, KindCounts> | null;
  pool: number | null;
  width: number;
  height: number;
  font: number;
  small: number;
}) {
  const bw = Math.round(width * 0.066);
  const pw = Math.round(width * 0.15);
  const maxCount = Math.max(1, totals.added, totals.changed, totals.removed);
  const hp = height * 0.56;
  const maxRibbon = Math.min(height * 0.26, hp / 2 - small * 1.5 - 20);
  const h = (value: number) => (value === 0 ? 4 : Math.max(14, (value / maxCount) * maxRibbon));
  const ha = h(totals.added);
  const hc = h(totals.changed);
  const hr = h(totals.removed);
  const mid = height / 2;
  const addX = Math.round(width * 0.04);
  const poolX = Math.round(width * 0.42);
  const endX = width - bw - Math.round(width * 0.14);
  const poolTop = mid - hp / 2;
  const changedY = byTool ? small + font + 34 : font + 20;
  const below = byTool ? font + small + 30 : font + 22;
  const removedY = height - below - hr;
  const endCenter = endX + bw / 2;
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} data-testid="event-flow" style={{ flex: "none" }}>
      <rect x={addX} y={mid - ha / 2} width={bw} height={ha} rx={8} fill={KIND_COLOR.added.bar} />
      <text x={addX + bw / 2} y={mid - ha / 2 - 14} textAnchor="middle" fontSize={font} fill={KIND_COLOR.added.fg} fontWeight={700} {...halo}>
        {KIND_LABEL.added} {fmt(totals.added)}
      </text>
      {byTool ? (
        <text x={addX} y={mid + ha / 2 + small + 14} fontSize={small} fill={C.ink3}>
          {byToolText(byTool, "added")}
        </text>
      ) : null}
      {ribbon(addX + bw, mid - ha / 2, ha, poolX, poolTop + 10, ha, KIND_COLOR.added.bar)}

      <rect x={poolX} y={poolTop} width={pw} height={hp} rx={14} fill={C.track} stroke={C.inkFaint} strokeWidth={2} />
      <text x={poolX + pw / 2} y={mid - 8} textAnchor="middle" fontSize={font} fontWeight={700} fill={C.ink}>
        지금 계정
      </text>
      <text x={poolX + pw / 2} y={mid + font + 8} textAnchor="middle" fontSize={font * 1.35} fontWeight={800} fill={C.ink}>
        {fmt(pool)}
      </text>

      {ribbon(poolX + pw, poolTop + 10, hc, endX, changedY, hc, KIND_COLOR.changed.bar)}
      <rect x={endX} y={changedY} width={bw} height={hc} rx={8} fill={KIND_COLOR.changed.bar} />
      <text x={endCenter} y={changedY - 12} textAnchor="middle" fontSize={font} fill={KIND_COLOR.changed.fg} fontWeight={700} {...halo}>
        {KIND_LABEL.changed} {fmt(totals.changed)}
      </text>
      {byTool ? (
        <text x={endCenter} y={small} textAnchor="middle" fontSize={small} fill={C.ink3}>
          {byToolText(byTool, "changed")}
        </text>
      ) : null}
      <path
        d={`M${endX + bw},${changedY + hc / 2} C${endX + bw + 60},${changedY + hc / 2} ${endX + bw + 60},${mid} ${endX + bw + 20},${mid} L${poolX + pw + 2},${mid}`}
        fill="none"
        stroke={KIND_COLOR.changed.bar}
        strokeWidth={4}
        strokeDasharray="10 10"
        opacity={0.7}
      />
      {ribbon(poolX + pw, poolTop + hp - hr - 10, hr, endX, removedY, hr, KIND_COLOR.removed.bar)}
      <rect x={endX} y={removedY} width={bw} height={hr} rx={8} fill={KIND_COLOR.removed.bar} />
      <text x={endCenter} y={removedY + hr + font + 6} textAnchor="middle" fontSize={font} fill={KIND_COLOR.removed.fg} fontWeight={700} {...halo}>
        {KIND_LABEL.removed} {fmt(totals.removed)}
      </text>
      {byTool ? (
        <text x={endCenter} y={removedY + hr + font + small + 18} textAnchor="middle" fontSize={small} fill={C.ink3}>
          {byToolText(byTool, "removed")}
        </text>
      ) : null}
      <text x={poolX + pw + 12} y={mid + small + 8} fontSize={small} fill={KIND_COLOR.changed.fg} {...halo}>
        바뀐 뒤 그대로 남음
      </text>
    </svg>
  );
}
