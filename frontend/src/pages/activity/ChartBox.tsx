import { useMemo } from "react";
import { useEChart } from "../../charts/useEChart";
import type { ChartOption } from "../../charts/echarts";
import { useTheme, type Theme } from "../../theme";

interface ChartBoxProps {
  label: string;
  build: (theme: Theme) => ChartOption;
  height: string;
  onClick?: (dataIndex: number, element: HTMLElement) => void;
}

export function ChartBox({ label, build, height, onClick }: ChartBoxProps) {
  const theme = useTheme();
  const option = useMemo(() => build(theme), [build, theme]);
  const ref = useEChart(option, { theme, onClick });
  return <div ref={ref} data-chart role="img" aria-label={label} className={`mt-3 w-full ${height}`} />;
}
