import { BarChart, type BarSeriesOption } from "echarts/charts";
import {
  AriaComponent,
  GridComponent,
  LegendComponent,
  TooltipComponent,
  type AriaComponentOption,
  type GridComponentOption,
  type LegendComponentOption,
  type TooltipComponentOption,
} from "echarts/components";
import * as echarts from "echarts/core";
import { SVGRenderer } from "echarts/renderers";
import { font, palette } from "../styles/tokens";
import type { Theme } from "../theme";

echarts.use([BarChart, GridComponent, LegendComponent, TooltipComponent, AriaComponent, SVGRenderer]);

export type ChartOption = echarts.ComposeOption<
  BarSeriesOption | GridComponentOption | LegendComponentOption | TooltipComponentOption | AriaComponentOption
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

function chartColors(theme: Theme): ChartColors {
  const p = palette[theme];
  return {
    jira: p.jira,
    jira1: p.jira1,
    jira3: p.jira3,
    ss: p.ss,
    ss1: p.ss1,
    ss3: p.ss3,
    act: p.act,
    idle: p.idle,
    other: p.other,
    text: p.ink,
    muted: p.ink3,
    grid: p.line,
    surface: p.surface,
  };
}

export const CHART_COLORS: Record<Theme, ChartColors> = { light: chartColors("light"), dark: chartColors("dark") };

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
    textStyle: { color: colors.text, fontFamily: font.fontSans },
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
