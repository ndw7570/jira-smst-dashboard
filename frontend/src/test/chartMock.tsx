import type { CapturedChart } from "./charts";

export const captured = new Map<string, CapturedChart>();

type MockProps = Omit<CapturedChart, "kind"> & { "aria-label": string };

function mockChart(kind: string) {
  return function MockChart(props: MockProps) {
    captured.set(props["aria-label"], { ...props, kind });
    const colors = props.data.datasets.map((set) => String(set.backgroundColor));
    return <canvas aria-label={props["aria-label"]} data-chart={kind} data-colors={colors.join(",")} role="img" />;
  };
}

export const Bar = mockChart("bar");
export const Doughnut = mockChart("doughnut");
export const Chart = mockChart("chart");

export function chart(label: string): CapturedChart {
  const found = captured.get(label);
  if (!found) throw new Error(`chart not rendered: ${label}`);
  return found;
}
