import "./register";
import type { TooltipModel } from "chart.js";
import { useState } from "react";
import { Bar, Chart, Doughnut } from "react-chartjs-2";
import type { Tool } from "../../api/types";
import type { StatusDist, TopItem, Trend } from "../../view/activity";
import { fmt, pct } from "../../view/format";
import { useChartPalette } from "./chartTheme";
import { stageColor } from "./palette";
import styles from "./Charts.module.css";

const TOOL_NAME: Record<Tool, string> = { jira: "Jira", smartsheet: "Smartsheet" };

type Tip = { title: string; lines: string[]; x: number; y: number };

type TooltipContext = { tooltip?: Pick<TooltipModel<"bar">, "opacity" | "title" | "body" | "caretX" | "caretY"> };

export function Empty() {
  return <div className={styles.empty}>해당 데이터 없음</div>;
}

function LegendList({ items }: { items: { label: string; color: string; value?: string }[] }) {
  return (
    <ul className={styles.legend}>
      {items.map((item) => (
        <li key={item.label}>
          <i aria-hidden="true" style={{ background: item.color }} />
          {item.label}
          {item.value ? <span className={styles.value}>{item.value}</span> : null}
        </li>
      ))}
    </ul>
  );
}

export function TopBarsChart({ tool, items, height }: { tool: Tool; items: TopItem[]; height: number }) {
  const palette = useChartPalette();
  const [tip, setTip] = useState<Tip | null>(null);
  if (!items.length) return <Empty />;

  function external({ tooltip }: TooltipContext) {
    if (!tooltip || tooltip.opacity === 0) {
      setTip(null);
      return;
    }
    setTip({
      title: (tooltip.title || []).join(" "),
      lines: (tooltip.body || []).flatMap((b) => b.lines || []).map((line) => String(line).trim()),
      x: tooltip.caretX,
      y: tooltip.caretY,
    });
  }

  return (
    <div className={styles.host} style={{ height }}>
      <Bar
        aria-label={`${TOOL_NAME[tool]} 프로젝트별 활동량`}
        role="img"
        data={{
          labels: items.map((item) => item.label),
          datasets: [
            {
              data: items.map((item) => item.n),
              backgroundColor: palette[tool],
              borderRadius: 4,
              barThickness: 14,
            },
          ],
        }}
        options={{
          indexAxis: "y",
          scales: {
            x: { grid: { color: palette.line }, ticks: { precision: 0, color: palette.ink2 } },
            y: { grid: { display: false }, ticks: { autoSkip: false, color: palette.ink2 } },
          },
          plugins: {
            legend: { display: false },
            tooltip: {
              enabled: false,
              external,
              callbacks: {
                title: (context) => items[context[0]?.dataIndex ?? 0]?.name ?? "",
                label: (context) => items[context.dataIndex]?.tip ?? [],
              },
            },
          },
        }}
      />
      {tip ? (
        <div role="tooltip" className={styles.tip} style={{ left: tip.x + 14, top: Math.max(0, tip.y - 18) }}>
          <b>{tip.title}</b>
          {tip.lines.map((line, i) => (
            <div key={`${i}-${line}`} className={i < 2 ? styles.tipHead : undefined}>
              {line}
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export function TrendChart({ tool, trend, height }: { tool: Tool; trend: Trend; height: number }) {
  const palette = useChartPalette();
  const [first, second] = trend.series;
  if (!first || !second) throw new Error(`trend for ${tool} needs two series`);
  const datasets =
    tool === "jira"
      ? [
          { type: "bar" as const, label: first.label, data: first.data, backgroundColor: palette.jira, borderRadius: 2 },
          { type: "bar" as const, label: second.label, data: second.data, backgroundColor: palette.aux, borderRadius: 2 },
        ]
      : [
          {
            type: "bar" as const,
            label: first.label,
            data: first.data,
            backgroundColor: palette.smartsheet,
            borderRadius: 2,
            order: 2,
          },
          {
            type: "line" as const,
            label: second.label,
            data: second.data,
            backgroundColor: palette.aux,
            borderColor: palette.aux,
            borderWidth: 2,
            pointRadius: 2,
            tension: 0.3,
            order: 1,
          },
        ];
  return (
    <div>
      <div className={styles.host} style={{ height }}>
        <Chart
          type="bar"
          aria-label={`${TOOL_NAME[tool]} 활동 추이`}
          role="img"
          data={{ labels: trend.labels, datasets }}
          options={{
            scales: {
              x: { grid: { display: false }, ticks: { maxRotation: 0, maxTicksLimit: 8, color: palette.ink2 } },
              y: { beginAtZero: true, grid: { color: palette.line }, ticks: { precision: 0, color: palette.ink2 } },
            },
            plugins: { legend: { display: false }, tooltip: { mode: "index", intersect: false } },
          }}
        />
      </div>
      <LegendList
        items={[
          { label: first.label, color: datasets[0].backgroundColor },
          { label: second.label, color: datasets[1].backgroundColor },
        ]}
      />
    </div>
  );
}

export function StatusDonut({ tool, dist, height }: { tool: Tool; dist: StatusDist; height: number }) {
  const palette = useChartPalette();
  if (!dist.total) return <Empty />;
  const colors = dist.keys.map((key) => stageColor(palette, tool, key));
  return (
    <div className={styles.donut}>
      <div className={styles.host} style={{ height }}>
        <Doughnut
          aria-label={`${TOOL_NAME[tool]} 진행 상태 분포`}
          role="img"
          data={{
            labels: dist.labels,
            datasets: [{ data: dist.data, backgroundColor: colors, borderColor: palette.card, borderWidth: 2 }],
          }}
          options={{
            cutout: "60%",
            plugins: {
              legend: { display: false },
              tooltip: {
                callbacks: {
                  label: (context) => `${context.label}: ${fmt(Number(context.raw))}건 (${pct(Number(context.raw), dist.total)}%)`,
                },
              },
            },
          }}
        />
      </div>
      <LegendList
        items={dist.labels.map((label, i) => ({
          label,
          color: colors[i],
          value: `${fmt(dist.data[i])}건 · ${pct(dist.data[i], dist.total)}%`,
        }))}
      />
    </div>
  );
}
