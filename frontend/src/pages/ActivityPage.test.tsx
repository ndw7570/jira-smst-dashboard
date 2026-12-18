import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { Dashboard, Risk } from "../api/dashboard";
import { CHART_COLORS, echarts } from "../charts/echarts";
import { buildDashboard, jiraTool, serveDashboard, smartsheetTool, type Period } from "../test/fixtures/dashboard";
import { renderApp } from "../test/renderApp";
import { dailyOption, monthDay, topOption } from "./activity/barOptions";

const PATH = "/activity?from=2026-12-01&to=2026-12-10";

function open(build?: (period: Period) => Dashboard) {
  serveDashboard(build);
  renderApp(PATH);
}

const region = (name: string) => screen.findByRole("region", { name });

function runFormatter(option: { tooltip?: unknown }, name: string, value: number) {
  const tooltip = option.tooltip as { formatter: (params: unknown) => string };
  return tooltip.formatter([{ name, value }]);
}

const risk = (index: number, overrides: Partial<Risk> = {}): Risk => ({
  t: `작업 ${index}`,
  sh: `시트 ${index}`,
  as: "사용자 01",
  ro: "R",
  desc: `합성 설명 ${index}`,
  st: "진행 중",
  m: "2026-12-08",
  ...overrides,
});

describe("activity option builders", () => {
  it("top: horizontal bars, truncated labels, full name in the tooltip", () => {
    const option = topOption("jira", [{ name: "<긴 이름>", value: 7 }], "light");
    const series = option.series as {
      type: string;
      data: number[];
      itemStyle: { color: string };
    }[];
    expect(series[0].type).toBe("bar");
    expect(series[0].data).toEqual([7]);
    expect(series[0].itemStyle.color).toBe(CHART_COLORS.light.jira);
    const yAxis = option.yAxis as {
      type: string;
      inverse: boolean;
      data: string[];
      axisLabel: { overflow: string };
    };
    expect(yAxis.type).toBe("category");
    expect(yAxis.inverse).toBe(true);
    expect(yAxis.axisLabel.overflow).toBe("truncate");
    expect(yAxis.data).toEqual(["<긴 이름>"]);
    expect((option.xAxis as { type: string }).type).toBe("value");
    expect(runFormatter(option, "<긴 이름>", 7)).toBe(`${echarts.format.encodeHTML("<긴 이름>")} · 활동 7`);
  });

  it("daily: vertical bars with M/D labels and a 「M/D 활동 n」 tooltip", () => {
    const option = dailyOption(
      "smartsheet",
      [
        { day: "2026-12-01", value: 3 },
        { day: "2026-12-10", value: 0 },
      ],
      "dark",
    );
    const series = option.series as {
      type: string;
      data: number[];
      itemStyle: { color: string };
    }[];
    expect(series[0].type).toBe("bar");
    expect(series[0].data).toEqual([3, 0]);
    expect(series[0].itemStyle.color).toBe(CHART_COLORS.dark.ss);
    expect((option.xAxis as { data: string[] }).data).toEqual(["12/1", "12/10"]);
    expect((option.xAxis as { type: string }).type).toBe("category");
    expect(runFormatter(option, "12/10", 4)).toBe("12/10 활동 4");
    expect(monthDay("2026-01-05")).toBe("1/5");
  });
});

describe("activity page #11 top bars", () => {
  it("draws both top-10 bar charts from the server lists", async () => {
    open();
    const jira = await region("Jira 스페이스별 활동 (상위 10)");
    const element = await within(jira).findByRole("img", {
      name: "Jira 스페이스별 활동 (상위 10) 그림",
    });
    const chart = echarts.getInstanceByDom(element);
    if (!chart) throw new Error("chart missing");
    const series = (chart.getOption().series as { type: string; data: number[] }[])[0];
    expect(series.type).toBe("bar");
    expect(series.data).toEqual([25, 15]);
    const ss = await region("Smartsheet 시트별 활동 (상위 10)");
    expect(within(ss).getByRole("img")).toBeInTheDocument();
  });

  it("says 해당 데이터 없음 for an empty list", async () => {
    open((period) =>
      buildDashboard(period, {
        tools: {
          jira: jiraTool(period, { top: [] }),
          smartsheet: smartsheetTool(period),
        },
      }),
    );
    const jira = await region("Jira 스페이스별 활동 (상위 10)");
    expect(jira).toHaveTextContent("해당 데이터 없음");
    expect(within(jira).queryByRole("img")).not.toBeInTheDocument();
  });
});

describe("activity page #12 daily bars", () => {
  it("renders a bar series, not a line, with M/D x labels", async () => {
    open();
    const ss = await region("Smartsheet 일별 활동");
    const element = await within(ss).findByRole("img", {
      name: "Smartsheet 일별 활동 그림",
    });
    const chart = echarts.getInstanceByDom(element);
    if (!chart) throw new Error("chart missing");
    const option = chart.getOption() as {
      series: { type: string }[];
      xAxis: { data: string[] }[];
    };
    expect(option.series[0].type).toBe("bar");
    expect(option.xAxis[0].data[0]).toBe("12/1");
    expect(await region("Jira 일별 활동")).toBeInTheDocument();
  });

  it("says 해당 데이터 없음 when the series is empty", async () => {
    open((period) =>
      buildDashboard(period, {
        tools: {
          jira: jiraTool(period, { daily: [] }),
          smartsheet: smartsheetTool(period),
        },
      }),
    );
    expect(await region("Jira 일별 활동")).toHaveTextContent("해당 데이터 없음");
  });
});

describe("activity page #13 quiet units", () => {
  it("lists names with 마지막 활동 or 기록 없음, counted in the title", async () => {
    open();
    const jira = await region("Jira 활동 없는 스페이스 1");
    expect(jira).toHaveTextContent("스페이스 다");
    expect(jira).toHaveTextContent("기록 없음");
    const ss = await region("Smartsheet 활동 없는 시트 1");
    expect(ss).toHaveTextContent("시트 나");
    expect(ss).toHaveTextContent("마지막 활동 2026-11-26");
  });

  it("says 없음 when nothing is quiet", async () => {
    open((period) =>
      buildDashboard(period, {
        tools: {
          jira: jiraTool(period, { quiet: [] }),
          smartsheet: smartsheetTool(period),
        },
      }),
    );
    const jira = await region("Jira 활동 없는 스페이스 0");
    expect(jira).toHaveTextContent("없음");
  });
});

describe("activity page #14 risk table", () => {
  it("shows 작업 · 시트 · R/O with the description in the tooltip", async () => {
    open();
    const card = await region("Smartsheet 리스크 표시 작업");
    expect(within(card).getByTestId("risk-count")).toHaveTextContent("1");
    expect(within(card).getByRole("columnheader", { name: "리스크 작업" })).toBeInTheDocument();
    const badge = within(card).getByText("R");
    expect(badge).toHaveAttribute("title", "합성 설명");
    expect(within(card).getByText("일정")).toBeInTheDocument();
  });

  it("shows the top 6 and 외 n건, with 「-」 for a missing R/O", async () => {
    open((period) =>
      buildDashboard(period, {
        risk: [...Array.from({ length: 8 }, (_, index) => risk(index + 1)), risk(9, { ro: "" })].map((row, index) =>
          index === 0 ? { ...row, ro: "" } : row,
        ),
      }),
    );
    const card = await region("Smartsheet 리스크 표시 작업");
    expect(within(card).getByTestId("risk-count")).toHaveTextContent("9");
    expect(within(card).getAllByRole("row")).toHaveLength(7);
    expect(within(card).getByText("외 3건")).toBeInTheDocument();
    expect(within(card).getAllByText("-")).toHaveLength(1);
  });

  it("shows 「-」 as the count when the risk list failed", async () => {
    open((period) => buildDashboard(period, { risk: null }));
    const card = await region("Smartsheet 리스크 표시 작업");
    expect(within(card).getByTestId("risk-count")).toHaveTextContent("-");
    expect(within(card).queryByRole("table")).not.toBeInTheDocument();
  });

  it("says 해당 없음 for an empty list", async () => {
    open((period) => buildDashboard(period, { risk: [] }));
    expect(await region("Smartsheet 리스크 표시 작업")).toHaveTextContent("해당 없음");
  });
});

describe("activity page errors", () => {
  it("shows the tool error in that tool's cards only", async () => {
    open((period) =>
      buildDashboard(period, {
        tools: { jira: null, smartsheet: smartsheetTool(period) },
        J: { at: 0, error: "Jira 연결 실패", stale: null, last_run: null, fill_error: null },
      }),
    );
    const jira = await region("Jira 일별 활동");
    expect(jira).toHaveTextContent("Jira 연결 실패");
    expect(await region("Smartsheet 일별 활동")).not.toHaveTextContent("연결 실패");
  });
});
