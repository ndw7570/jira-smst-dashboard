import type { ChangeReason, KindCounts, ReasonCounts, TvToolKey } from "../../api/tv";
import { KINDS, KIND_COLOR, KIND_LABEL } from "../parts";
import { C, TOOL_LABEL, TOOLS, fmt } from "../theme";

const ARROW_GAP = 12;
const ARROW_HEAD = 14;
const REASON_ORDER: ChangeReason[] = ["inactive", "reactivated", "unassigned", "declined", "seat_changed", "permission", "other"];
export const REASON_SHORT: Record<ChangeReason, string> = {
  inactive: "비활성화",
  reactivated: "다시 활성",
  unassigned: "배정 해제",
  declined: "초대 거절",
  seat_changed: "종류 변경",
  permission: "권한",
  other: "기타",
};

export function reasonLine(reasons: ReasonCounts): string {
  return REASON_ORDER.filter((reason) => reasons[reason] > 0)
    .map((reason) => `${REASON_SHORT[reason]} ${fmt(reasons[reason])}`)
    .join(" ");
}

function Arrow({ from, to, y }: { from: number; to: number; y: number }) {
  return (
    <g data-arrow>
      <line x1={from} y1={y} x2={to - ARROW_HEAD} y2={y} stroke={C.inkFaint} strokeWidth={4} />
      <path d={`M${to},${y} L${to - ARROW_HEAD},${y - 10} L${to - ARROW_HEAD},${y + 10} Z`} fill={C.inkFaint} />
    </g>
  );
}

export function EventLine({
  totals,
  byTool,
  reasons,
  pool,
  width,
  height: fullHeight,
  font,
  small,
}: {
  totals: KindCounts;
  byTool: Record<TvToolKey, KindCounts> | null;
  reasons: ReasonCounts | null;
  pool: number | null;
  width: number;
  height: number;
  font: number;
  small: number;
}) {
  const reasonText = reasons ? reasonLine(reasons) : "";
  const reasonH = reasonText ? small + 16 : 0;
  const height = fullHeight - reasonH;
  const column = width / 4;
  const stepW = Math.round(column * 0.5);
  const poolW = Math.round(column * 0.8);
  const reserve = Math.max(font + 18, byTool ? small * 2 + 26 : 0);
  const poolH = height - 2 * reserve;
  const maxStep = poolH * 0.8;
  const maxCount = Math.max(1, ...KINDS.map((kind) => totals[kind]));
  const mid = height / 2;
  const center = (i: number) => column * (i + 0.5);
  const steps = KINDS.map((kind, i) => {
    const h = Math.max(4, (totals[kind] / maxCount) * maxStep);
    return { kind, h, x: center(i) - stepW / 2, y: mid - h / 2 };
  });
  const poolX = center(3) - poolW / 2;
  const rights = [...steps.map((step) => step.x + stepW), poolX + poolW];
  const lefts = [...steps.map((step) => step.x), poolX];
  const reasonX = steps[1].x;
  const reasonRoom = width - reasonX - 8;
  const reasonGuess = Array.from(reasonText).length * small * 0.92;
  return (
    <svg width={width} height={fullHeight} viewBox={`0 0 ${width} ${fullHeight}`} data-testid="event-line" style={{ flex: "none" }}>
      {steps.map((step, i) => (
        <g key={step.kind}>
          <rect data-box={step.kind} x={step.x} y={step.y} width={stepW} height={step.h} rx={8} fill={KIND_COLOR[step.kind].bar} />
          <text x={center(i)} y={step.y - 12} textAnchor="middle" fontSize={font} fontWeight={700} fill={KIND_COLOR[step.kind].fg}>
            {KIND_LABEL[step.kind]} {fmt(totals[step.kind])}
          </text>
          {byTool
            ? TOOLS.map((tool, line) => (
                <text key={tool} x={center(i)} y={step.y + step.h + (small + 8) * (line + 1)} textAnchor="middle" fontSize={small} fill={C.ink3}>
                  {TOOL_LABEL[tool]} {fmt(byTool[tool][step.kind])}
                </text>
              ))
            : null}
        </g>
      ))}
      <rect data-box="pool" x={poolX} y={reserve} width={poolW} height={poolH} rx={14} fill={C.track} stroke={C.inkFaint} strokeWidth={2} />
      <text x={center(3)} y={mid - 8} textAnchor="middle" fontSize={font} fontWeight={700} fill={C.ink}>
        지금 계정
      </text>
      <text x={center(3)} y={mid + font + 8} textAnchor="middle" fontSize={font * 1.35} fontWeight={800} fill={C.ink}>
        {fmt(pool)}
      </text>
      {[0, 1, 2].map((i) => (
        <Arrow key={i} from={rights[i] + ARROW_GAP} to={lefts[i + 1] - ARROW_GAP} y={mid} />
      ))}
      {reasonText ? (
        <text
          data-testid="change-reasons"
          x={reasonX}
          y={fullHeight - 8}
          fontSize={small}
          fill={KIND_COLOR.changed.fg}
          {...(reasonGuess > reasonRoom ? { textLength: reasonRoom, lengthAdjust: "spacingAndGlyphs" } : {})}
        >
          {reasonText}
        </text>
      ) : null}
    </svg>
  );
}
