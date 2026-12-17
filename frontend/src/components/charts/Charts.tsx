import "./register";
import type { TooltipModel } from "chart.js";
import type { ReactNode } from "react";
import { useContext, useLayoutEffect, useRef, useState } from "react";
import { Bar, Chart, Doughnut } from "react-chartjs-2";
import type { Tool } from "../../api/types";
import type { StatusDist, TopItem, Trend } from "../../view/activity";
import { fmt, pct } from "../../view/format";
import { PrintMode, useChartPalette } from "./chartTheme";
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

const TIP_GAP = 14;
const VIEWPORT_MARGIN = 8;

export function clampTipLeft(caretX: number, width: number, hostLeft: number, viewport: number): number {
  let x = caretX + TIP_GAP;
  if (hostLeft + x + width > viewport - VIEWPORT_MARGIN) x = caretX - TIP_GAP - width;
  if (hostLeft + x < VIEWPORT_MARGIN) x = VIEWPORT_MARGIN - hostLeft;
  return x;
}

function TableView({ head, rows }: { head: string[]; rows: { key: string; cells: ReactNode[] }[] }) {
  const printing = useContext(PrintMode);
  if (printing) return null;
  return (
    <details className={styles.tableView}>
      <summary>표로 보기</summary>
      <div className={styles.tableWrap}>
        <table>
          <thead>
            <tr>
              {head.map((label) => (
                <th key={label} scope="col">
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.key}>
                {row.cells.map((cell, i) =>
                  i === 0 ? (
                    <th key={i} scope="row">
                      {cell}
                    </th>
                  ) : (
                    <td key={i}>{cell}</td>
                  ),
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

export function TopBarsChart({ tool, items, height }: { tool: Tool; items: TopItem[]; height: number }) {
  const palette = useChartPalette();
  const [tip, setTip] = useState<Tip | null>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const element = tipRef.current;
    const host = hostRef.current;
    if (!tip || !element || !host) return;
    const left = clampTipLeft(tip.x, element.offsetWidth, host.getBoundingClientRect().left, window.innerWidth);
    element.style.left = `${left}px`;
  }, [tip]);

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
    <div>
      <div ref={hostRef} className={styles.host} style={{ height }}>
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
          <div
            ref={tipRef}
            role="tooltip"
            className={styles.tip}
            style={{ left: tip.x + TIP_GAP, top: Math.max(0, tip.y - 18) }}
          >
            <b>{tip.title}</b>
            {tip.lines.map((line, i) => (
              <div key={`${i}-${line}`} className={i < 2 ? styles.tipHead : undefined}>
                {line}
              </div>
            ))}
          </div>
        ) : null}
      </div>
      <TableView
        head={[tool === "jira" ? "스페이스" : "시트", tool === "jira" ? "갱신 작업" : "수정 행", "내역"]}
        rows={items.map((item) => ({
          key: item.name,
          cells: [item.name, fmt(item.n), item.tip.map((line, i) => <div key={`${i}-${line}`}>{line.trim()}</div>)],
        }))}
      />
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
          {
            type: "bar" as const,
            label: first.label,
            data: first.data,
            backgroundColor: palette.jira,
            borderRadius: 2,
          },
          {
            type: "bar" as const,
            label: second.label,
            data: second.data,
            backgroundColor: palette.aux,
            borderRadius: 2,
          },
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
      <TableView
        head={["날짜", first.label, second.label]}
        rows={trend.labels.map((label, i) => ({
          key: label,
          cells: [label, fmt(first.data[i]), fmt(second.data[i])],
        }))}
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
                  label: (context) =>
                    `${context.label}: ${fmt(Number(context.raw))}건 (${pct(Number(context.raw), dist.total)}%)`,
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
