import type { DayValue, MonthValue } from "../../api/dashboard";
import { CHART_COLORS, type ChartOption } from "../../charts/echarts";
import type { Theme } from "../../theme";
import { TOOL_NAME, type ToolKey } from "../overview/tools";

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

function monthLabel(month: string): string {
  return `${Number(month.slice(5, 7))}월`;
}

export function monthlyAccountsOption(tools: { tool: ToolKey; months: MonthValue[] }[], theme: Theme): ChartOption {
  const colors = CHART_COLORS[theme];
  const months = tools[0]?.months ?? [];
  return {
    grid: { left: 8, right: 8, top: 32, bottom: 8, containLabel: true },
    legend: { top: 0, left: 0 },
    xAxis: { type: "category", data: months.map((item) => monthLabel(item.month)) },
    yAxis: { type: "value", minInterval: 1 },
    series: tools.map(({ tool, months: values }) => ({
      type: "bar",
      name: TOOL_NAME[tool],
      stack: "accounts",
      data: values.map((item) => item.value),
      itemStyle: { color: colors[TOOL_COLOR[tool]] },
    })),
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
