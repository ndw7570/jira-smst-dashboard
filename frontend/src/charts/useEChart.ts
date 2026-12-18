import { useContext, useEffect, useRef } from "react";
import { ForcedTheme, type Theme } from "../theme";
import { CHART_THEME_NAME, echarts, type ChartOption } from "./echarts";

type Chart = ReturnType<typeof echarts.init>;

interface EChartOptions {
  theme: Theme;
  onClick?: (dataIndex: number, element: HTMLElement) => void;
}

export function useEChart(option: ChartOption, { theme, onClick }: EChartOptions) {
  const ref = useRef<HTMLDivElement>(null);
  const chartRef = useRef<Chart | null>(null);
  const clickRef = useRef(onClick);
  const printing = useContext(ForcedTheme) !== null;

  useEffect(() => {
    const element = ref.current;
    if (!element) throw new Error("useEChart needs its ref on a rendered element");
    const chart = echarts.init(element, CHART_THEME_NAME[theme], { renderer: "svg" });
    chartRef.current = chart;
    chart.on("click", (params) => clickRef.current?.(params.dataIndex, element));
    const observer = new ResizeObserver(() => chart.resize());
    observer.observe(element);
    return () => {
      observer.disconnect();
      chart.dispose();
      chartRef.current = null;
    };
  }, [theme]);

  useEffect(() => {
    clickRef.current = onClick;
  }, [onClick]);

  useEffect(() => {
    chartRef.current?.setOption(printing ? { ...option, animation: false } : option, { notMerge: true });
  }, [option, theme, printing]);

  return ref;
}
