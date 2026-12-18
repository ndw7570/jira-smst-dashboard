import type { DayValue, NameValue } from "../../api/dashboard";
import { CHART_COLORS, echarts, type ChartOption } from "../../charts/echarts";
import type { Theme } from "../../theme";
import type { ToolKey } from "../overview/tools";

const TOOL_COLOR = { jira: "jira", smartsheet: "ss" } as const;

export function monthDay(day: string): string {
  const [, month, date] = day.split("-");
  return `${Number(month)}/${Number(date)}`;
}

function tooltipValue(params: unknown): { name: string; value: number } {
  const first = (Array.isArray(params) ? params[0] : params) as {
    name: string;
    value: number;
  };
  return { name: first.name, value: first.value };
}

export function topOption(tool: ToolKey, top: NameValue[], theme: Theme): ChartOption {
  const colors = CHART_COLORS[theme];
  return {
    grid: { left: 8, right: 24, top: 8, bottom: 8, containLabel: true },
    tooltip: {
      trigger: "axis",
      axisPointer: { type: "shadow" },
      formatter: (params) => {
        const { name, value } = tooltipValue(params);
        return `${echarts.format.encodeHTML(name)} · 활동 ${value}`;
      },
    },
    xAxis: { type: "value", minInterval: 1 },
    yAxis: {
      type: "category",
      inverse: true,
      data: top.map((item) => item.name),
      axisLabel: { width: 120, overflow: "truncate", color: colors.text },
    },
    series: [
      {
        type: "bar",
        data: top.map((item) => item.value),
        itemStyle: { color: colors[TOOL_COLOR[tool]] },
        label: { show: true, position: "right", color: colors.text },
      },
    ],
  };
}

export function dailyOption(tool: ToolKey, daily: DayValue[], theme: Theme): ChartOption {
  const colors = CHART_COLORS[theme];
  return {
    grid: { left: 8, right: 8, top: 16, bottom: 8, containLabel: true },
    tooltip: {
      trigger: "axis",
      axisPointer: { type: "shadow" },
      formatter: (params) => {
        const { name, value } = tooltipValue(params);
        return `${name} 활동 ${value}`;
      },
    },
    xAxis: {
      type: "category",
      data: daily.map((item) => monthDay(item.day)),
      axisLabel: { hideOverlap: true },
    },
    yAxis: { type: "value", minInterval: 1 },
    series: [
      {
        type: "bar",
        data: daily.map((item) => item.value),
        itemStyle: { color: colors[TOOL_COLOR[tool]] },
      },
    ],
  };
}
