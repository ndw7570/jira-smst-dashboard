import { useState } from "react";
import { CHART_COLORS } from "../../charts/echarts";
import { Card } from "../../components/ui/Card";
import { fmtNum, pctHalfUp } from "../../format";
import { useTheme } from "../../theme";
import { useOpenPanel } from "../../unit/unitPanelContext";
import { Legend } from "./Legend";
import type { Tools } from "./overviewMath";
import { TOOL_KEYS, TOOL_NAME, type ToolKey } from "./tools";

const W = 900;
const H = 210;
const PAD = { l: 44, r: 14, t: 12, b: 28 };
const PLOT_W = W - PAD.l - PAD.r;
const PLOT_H = H - PAD.t - PAD.b;

const slash = (day: string) => `${Number(day.slice(5, 7))}/${Number(day.slice(8, 10))}`;

function Ring({ tool, used, accounts }: { tool: ToolKey; used: number; accounts: number }) {
  const colors = CHART_COLORS[useTheme()];
  const size = 72;
  const stroke = 8;
  const radius = (size - stroke) / 2;
  const round = 2 * Math.PI * radius;
  const rate = pctHalfUp(used, accounts);
  const center = size / 2;
  return (
    <svg role="img" aria-label={`${TOOL_NAME[tool]} 사용률 ${rate}%`} width={size} height={size}>
      <circle cx={center} cy={center} r={radius} fill="none" stroke={colors.grid} strokeWidth={stroke} />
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
      <text x={center} y={center + 1} textAnchor="middle" fontSize={17} fontWeight={800} fill={colors.text}>
        {rate}%
      </text>
      <text x={center} y={center + 13} textAnchor="middle" fontSize={8} fill={colors.muted}>
        {TOOL_NAME[tool]}
      </text>
    </svg>
  );
}

export function DailyAreaCard({ tools }: { tools: Tools }) {
  const colors = CHART_COLORS[useTheme()];
  const openPanel = useOpenPanel();
  const [hover, setHover] = useState<number | null>(null);
  const days = (tools.jira?.daily ?? tools.smartsheet?.daily ?? []).map((item) => item.day);
  const series = TOOL_KEYS.flatMap((tool) => {
    const daily = tools[tool]?.daily;
    return daily ? [{ tool, values: daily.map((item) => item.value) }] : [];
  });
  const valueOf = (tool: ToolKey, index: number) => tools[tool]?.daily[index]?.value ?? 0;
  const n = days.length;
  const top = Math.max(1, ...series.flatMap((item) => item.values));
  const x = (index: number) => PAD.l + (PLOT_W * (index + 0.5)) / Math.max(n, 1);
  const y = (value: number) => PAD.t + PLOT_H * (1 - value / top);
  const ticks = [0, Math.round(top / 2), top];
  const openDay = (index: number, opener: HTMLElement) => {
    const tool: ToolKey =
      tools.smartsheet === null || (tools.jira !== null && valueOf("jira", index) >= valueOf("smartsheet", index))
        ? "jira"
        : "smartsheet";
    openPanel({ kind: "day", tool, day: days[index] }, opener);
  };
  return (
    <Card role="region" aria-label="일별 활동" className="p-4">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <h3 className="font-semibold">일별 활동</h3>
        <Legend
          className="ml-auto"
          items={[
            { label: "Jira 티켓", swatch: "bg-jira" },
            { label: "Smartsheet 행", swatch: "bg-ss" },
          ]}
        />
      </div>
      {n === 0 ? (
        <p className="py-10 text-center text-sm text-gray-400">해당 데이터 없음</p>
      ) : (
        <div className="relative">
          <svg role="img" aria-label="일별 활동 그림" viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full">
            {ticks.map((tick) => (
              <g key={tick}>
                <line x1={PAD.l} x2={W - PAD.r} y1={y(tick)} y2={y(tick)} stroke={colors.grid} />
                <text x={PAD.l - 8} y={y(tick) + 4} textAnchor="end" fontSize={11} fill={colors.muted}>
                  {fmtNum(tick)}
                </text>
              </g>
            ))}
            {series.map(({ tool, values }) => {
              const color = tool === "jira" ? colors.jira : colors.ss;
              const points = values.map((value, index) => `${x(index)},${y(value)}`).join(" ");
              return (
                <g key={tool}>
                  <polygon points={`${x(0)},${y(0)} ${points} ${x(n - 1)},${y(0)}`} fill={color} opacity={0.12} />
                  <polyline points={points} fill="none" stroke={color} strokeWidth={2.5} strokeLinejoin="round" />
                </g>
              );
            })}
            {days.map((day, index) =>
              index % 7 === 0 ? (
                <text key={day} x={x(index)} y={H - 8} textAnchor="middle" fontSize={11} fill={colors.muted}>
                  {slash(day)}
                </text>
              ) : null,
            )}
            {hover === null ? null : (
              <line x1={x(hover)} x2={x(hover)} y1={PAD.t} y2={y(0)} stroke={colors.muted} strokeDasharray="3 3" />
            )}
          </svg>
          <div
            className="absolute flex"
            style={{ left: `${(PAD.l / W) * 100}%`, right: `${(PAD.r / W) * 100}%`, top: 0, bottom: `${(PAD.b / H) * 100}%` }}
            onMouseLeave={() => setHover(null)}
          >
            {days.map((day, index) => (
              <button
                key={day}
                type="button"
                tabIndex={-1}
                aria-haspopup="dialog"
                aria-label={`${slash(day)} Jira ${valueOf("jira", index)} · Smartsheet ${valueOf("smartsheet", index)}`}
                className="h-full flex-1 cursor-pointer"
                onMouseEnter={() => setHover(index)}
                onClick={(event) => openDay(index, event.currentTarget)}
              />
            ))}
          </div>
          {hover === null ? null : (
            <div
              role="tooltip"
              className="pointer-events-none absolute top-0 -translate-x-1/2 rounded-md border border-gray-200 bg-white px-2 py-1 text-xs whitespace-nowrap text-gray-900 shadow-sm dark:border-gray-700 dark:bg-gray-900 dark:text-gray-50"
              style={{ left: `${(x(hover) / W) * 100}%` }}
            >
              <b className="num">{slash(days[hover])}</b>
              {series.map(({ tool }) => (
                <span key={tool} className="num ml-2">
                  {TOOL_NAME[tool]} {fmtNum(valueOf(tool, hover))}
                </span>
              ))}
            </div>
          )}
        </div>
      )}
      <div className="mt-2 flex flex-wrap items-center gap-4">
        {TOOL_KEYS.map((tool) => {
          const data = tools[tool];
          return data ? <Ring key={tool} tool={tool} used={data.used} accounts={data.accounts} /> : null;
        })}
        <p className="text-xs text-gray-500 dark:text-gray-400">사용률 = 기간 안 활동한 계정 ÷ 계정</p>
      </div>
    </Card>
  );
}
