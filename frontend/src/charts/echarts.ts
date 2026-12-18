import { BarChart, TreemapChart, type BarSeriesOption, type TreemapSeriesOption } from "echarts/charts";
import {
  AriaComponent,
  GridComponent,
  TooltipComponent,
  type AriaComponentOption,
  type GridComponentOption,
  type TooltipComponentOption,
} from "echarts/components";
import * as echarts from "echarts/core";
import { SVGRenderer } from "echarts/renderers";
import type { Theme } from "../theme";

echarts.use([BarChart, TreemapChart, GridComponent, TooltipComponent, AriaComponent, SVGRenderer]);

export type ChartOption = echarts.ComposeOption<
  BarSeriesOption | TreemapSeriesOption | GridComponentOption | TooltipComponentOption | AriaComponentOption
>;

export interface ChartColors {
  jira: string;
  jira1: string;
  jira3: string;
  ss: string;
  ss1: string;
  ss3: string;
  act: string;
  idle: string;
  other: string;
  text: string;
  muted: string;
  grid: string;
  surface: string;
}

export const CHART_COLORS: Record<Theme, ChartColors> = {
  light: {
    jira: "#2a78d6",
    jira1: "#86b6ef",
    jira3: "#184f95",
    ss: "#eb6834",
    ss1: "#f2966f",
    ss3: "#a8411a",
    act: "#0ca30c",
    idle: "#d03b3b",
    other: "#c9d0d8",
    text: "#111827",
    muted: "#6b7280",
    grid: "#e5e7eb",
    surface: "#ffffff",
  },
  dark: {
    jira: "#3987e5",
    jira1: "#1f5aa8",
    jira3: "#8dbdf3",
    ss: "#d95926",
    ss1: "#a3431b",
    ss3: "#f39a74",
    act: "#22b322",
    idle: "#e05252",
    other: "#6b7280",
    text: "#f9fafb",
    muted: "#9ca3af",
    grid: "#374151",
    surface: "#111827",
  },
};

function themeOf(colors: ChartColors) {
  const axis = {
    axisLine: { lineStyle: { color: colors.grid } },
    axisTick: { lineStyle: { color: colors.grid } },
    axisLabel: { color: colors.muted },
    splitLine: { lineStyle: { color: colors.grid } },
  };
  return {
    color: [colors.jira, colors.ss],
    backgroundColor: "transparent",
    textStyle: { color: colors.text, fontFamily: '"Pretendard Variable", Pretendard, system-ui, sans-serif' },
    categoryAxis: axis,
    valueAxis: axis,
    tooltip: {
      backgroundColor: colors.surface,
      borderColor: colors.grid,
      textStyle: { color: colors.text },
    },
  };
}

export const CHART_THEME_NAME: Record<Theme, string> = { light: "ix-light", dark: "ix-dark" };

echarts.registerTheme(CHART_THEME_NAME.light, themeOf(CHART_COLORS.light));
echarts.registerTheme(CHART_THEME_NAME.dark, themeOf(CHART_COLORS.dark));

export { echarts };
