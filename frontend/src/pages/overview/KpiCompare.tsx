import { useId, useState, type ReactNode } from "react";
import type { Tool } from "../../api/dashboard";
import { CHART_COLORS } from "../../charts/echarts";
import { fmtNum, pctHalfUp, prevTag, type Covered } from "../../format";
import { cx } from "../../lib/cx";
import { useTheme } from "../../theme";
import { ToolDot } from "./ToolDot";
import type { Tools } from "./overviewMath";
import { TOOL_KEYS, TOOL_NAME, type ToolKey } from "./tools";

const BAR = { jira: "bg-jira", smartsheet: "bg-ss" } as const;
const MUTED = "text-ink-3";
const INK = "text-ink";

export type ToolPick = (tool: Tool) => number;

export function toolRate(tool: Tool): number {
  return pctHalfUp(tool.used, tool.accounts);
}

function DeltaMark({ diff, unit, toned }: { diff: number | null; unit: string; toned: boolean }) {
  if (diff === null) return <span>-</span>;
  if (diff === 0) return <span>직전과 같음</span>;
  const tone = !toned ? "" : diff > 0 ? "text-act" : "text-idle";
  return (
    <span className={cx("font-semibold", tone)}>
      {diff > 0 ? "▲" : "▼"} {fmtNum(Math.abs(diff))}
      {unit}
    </span>
  );
}

export interface DeltaSpec {
  prev: Tools | null;
  pick: ToolPick;
  unit: string;
  toned: boolean;
  days: number;
  covered: Covered;
}

function shortTag(tool: ToolKey, { covered, days }: DeltaSpec): string {
  const known = covered[tool];
  return known === null || known >= days ? "" : ` · ${prevTag(known)}`;
}

function toolDiff(tools: Tools, tool: ToolKey, { prev, pick }: DeltaSpec): number | null {
  const now = tools[tool];
  const before = prev?.[tool] ?? null;
  return now === null || before === null ? null : pick(now) - pick(before);
}

export function CompareStrip({
  label,
  tools,
  delta,
  className,
  children,
}: {
  label: string;
  tools: Tools;
  delta: DeltaSpec;
  className?: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const tipId = useId();
  return (
    <div
      role="group"
      aria-label={`${label} 도구별`}
      aria-describedby={open ? tipId : undefined}
      tabIndex={0}
      className={cx("relative mt-auto pt-3 outline-none focus-visible:ring-2 focus-visible:ring-focus", className)}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onFocus={() => setOpen(true)}
      onBlur={() => setOpen(false)}
    >
      {children}
      {open ? (
        <div
          id={tipId}
          role="tooltip"
          className={cx(
            "pointer-events-none absolute bottom-full left-0 z-10 mb-1 rounded-md border px-2 py-1 text-xs whitespace-nowrap shadow-sm",
            "border-line bg-surface",
            INK,
          )}
        >
          <div className={MUTED}>직전 {delta.days}일 대비</div>
          {TOOL_KEYS.map((tool) => (
            <div key={tool} className="num">
              {TOOL_NAME[tool]} <DeltaMark diff={toolDiff(tools, tool, delta)} unit={delta.unit} toned={delta.toned} />
              {shortTag(tool, delta)}
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function ToolLabel({ tool, text }: { tool: ToolKey; text: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <ToolDot tool={tool} />
      {TOOL_NAME[tool]} <b className={cx("font-bold", INK)}>{text}</b>
    </span>
  );
}

export function SplitBar({ tools, pick, suffix }: { tools: Tools; pick: ToolPick; suffix: Record<ToolKey, string> }) {
  const value = (tool: ToolKey) => {
    const data = tools[tool];
    return data === null ? null : pick(data);
  };
  const sum = TOOL_KEYS.reduce((total, tool) => total + (value(tool) ?? 0), 0);
  return (
    <>
      <div aria-hidden="true" className="flex h-2.5 gap-0.5 overflow-hidden rounded-sm bg-surface-2">
        {TOOL_KEYS.map((tool) => {
          const part = value(tool) ?? 0;
          return part === 0 ? null : (
            <i
              key={tool}
              data-part={tool}
              className={cx("block h-full", BAR[tool])}
              style={{ width: `${(part / sum) * 100}%` }}
            />
          );
        })}
      </div>
      <div className={cx("num mt-1.5 flex flex-wrap justify-between gap-x-3 text-xs", MUTED)}>
        {TOOL_KEYS.map((tool) => {
          const part = value(tool);
          return <ToolLabel key={tool} tool={tool} text={part === null ? "-" : `${fmtNum(part)}${suffix[tool]}`} />;
        })}
      </div>
    </>
  );
}

function Ring({ tool, data }: { tool: ToolKey; data: Tool | null }) {
  const colors = CHART_COLORS[useTheme()];
  const size = 64;
  const stroke = 7;
  const radius = (size - stroke) / 2;
  const round = 2 * Math.PI * radius;
  const rate = data === null ? null : toolRate(data);
  const center = size / 2;
  return (
    <svg
      role="img"
      aria-label={`${TOOL_NAME[tool]} 사용률 ${rate === null ? "-" : `${rate}%`}`}
      width={size}
      height={size}
      className="shrink-0"
    >
      <circle cx={center} cy={center} r={radius} fill="none" stroke={colors.grid} strokeWidth={stroke} />
      {rate === null ? null : (
        <circle
          cx={center}
          cy={center}
          r={radius}
          fill="none"
          stroke={tool === "jira" ? colors.jira : colors.ss}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={`${(round * rate) / 100} ${round}`}
          transform={`rotate(-90 ${center} ${center})`}
        />
      )}
      <text x={center} y={center + 1} textAnchor="middle" fontSize={15} fontWeight={800} fill={colors.text}>
        {rate === null ? "-" : `${rate}%`}
      </text>
      <text x={center} y={center + 12} textAnchor="middle" fontSize={7} fill={colors.muted}>
        {TOOL_NAME[tool]}
      </text>
    </svg>
  );
}

export function RatePair({ tools }: { tools: Tools }) {
  const ratio = (tool: ToolKey) => {
    const data = tools[tool];
    return data === null ? "-" : `${fmtNum(data.used)}/${fmtNum(data.accounts)}`;
  };
  return (
    <div className="flex items-center justify-around gap-3">
      {TOOL_KEYS.map((tool) => (
        <Ring key={tool} tool={tool} data={tools[tool]} />
      ))}
      <p className={cx("num text-xs leading-5", MUTED)}>
        사용 ÷ 계정
        <br />
        Jira {ratio("jira")}
        <br />
        Smartsheet {ratio("smartsheet")}
      </p>
    </div>
  );
}

export function PerPersonBars({ tools }: { tools: Tools }) {
  const value = (tool: ToolKey) => tools[tool]?.per_person ?? null;
  const top = Math.max(0, ...TOOL_KEYS.map((tool) => value(tool) ?? 0));
  const present = TOOL_KEYS.map(value).filter((part): part is number => part !== null);
  const tied = present.length > 1 && present.every((part) => part === present[0]);
  const winner = tied ? null : (TOOL_KEYS.find((tool) => value(tool) !== null && value(tool) === top) ?? null);
  return (
    <div className={cx("grid grid-cols-[auto_1fr_auto] items-center gap-x-2 gap-y-1 text-xs", MUTED)}>
      {TOOL_KEYS.map((tool) => {
        const part = value(tool);
        return [
          <span key={`${tool}-name`} className="flex items-center gap-1.5">
            <ToolDot tool={tool} />
            {TOOL_NAME[tool]}
          </span>,
          <i
            key={`${tool}-bar`}
            aria-hidden="true"
            data-part={tool}
            className={cx("block h-2 rounded-sm", BAR[tool])}
            style={{ width: `${top === 0 || part === null ? 0 : (part / top) * 100}%` }}
          />,
          <b key={`${tool}-value`} className={cx("num text-right", INK, winner === tool ? "font-extrabold" : "font-medium")}>
            {part === null ? "-" : `${fmtNum(part)}건`}
          </b>,
        ];
      })}
    </div>
  );
}

export function TwoSpark({ tools, days }: { tools: Tools; days: number }) {
  const colors = CHART_COLORS[useTheme()];
  const series = TOOL_KEYS.flatMap((tool) => {
    const daily = tools[tool]?.daily;
    return daily ? [{ tool, values: daily.slice(-days).map((item) => item.value) }] : [];
  });
  const length = Math.max(0, ...series.map((item) => item.values.length));
  if (length < 2) return null;
  const width = 120;
  const height = 36;
  const top = Math.max(1, ...series.flatMap((item) => item.values));
  return (
    <svg role="img" aria-label="활동 추세 Jira · Smartsheet" width={width} height={height} className="shrink-0">
      {series.map(({ tool, values }) => (
        <polyline
          key={tool}
          data-series={tool}
          points={values
            .map((value, index) => `${(index / (length - 1)) * width},${height - 3 - (value / top) * (height - 8)}`)
            .join(" ")}
          fill="none"
          stroke={tool === "jira" ? colors.jira : colors.ss}
          strokeWidth={2}
        />
      ))}
    </svg>
  );
}
