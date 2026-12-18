import { render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CHART_COLORS, echarts, type ChartOption } from "./echarts";
import { observers } from "../test/chartDom";
import { useEChart } from "./useEChart";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const option: ChartOption = {
  xAxis: { type: "category", data: ["12/1", "12/2"] },
  yAxis: { type: "value" },
  series: [{ type: "bar", data: [3, 5] }],
};

function Chart({ value, theme }: { value: ChartOption; theme: "light" | "dark" }) {
  const ref = useEChart(value, { theme });
  return <div ref={ref} data-testid="chart" style={{ width: "400px", height: "200px" }} />;
}

describe("useEChart", () => {
  it("draws SVG with the theme and cleans up on unmount", () => {
    const { getByTestId, unmount } = render(<Chart value={option} theme="light" />);
    const element = getByTestId("chart");
    expect(element.querySelector("svg")).not.toBeNull();
    const chart = echarts.getInstanceByDom(element);
    expect(chart).toBeDefined();
    expect(element.querySelector(`path[fill="${CHART_COLORS.light.jira}"]`)).not.toBeNull();
    unmount();
    expect(echarts.getInstanceByDom(element)).toBeUndefined();
    expect(observers.every((entry) => entry.disconnected)).toBe(true);
  });

  it("follows size changes", () => {
    const { getByTestId } = render(<Chart value={option} theme="light" />);
    const chart = echarts.getInstanceByDom(getByTestId("chart"));
    if (!chart) throw new Error("chart missing");
    const resize = vi.spyOn(chart, "resize");
    observers.at(-1)?.callback();
    expect(resize).toHaveBeenCalled();
  });

  it("redraws with the dark colors when the theme changes", () => {
    const { getByTestId, rerender } = render(<Chart value={option} theme="light" />);
    rerender(<Chart value={option} theme="dark" />);
    const element = getByTestId("chart");
    expect(element.querySelector(`path[fill="${CHART_COLORS.dark.jira}"]`)).not.toBeNull();
  });
});
