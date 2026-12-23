import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { Dashboard, Risk } from "../api/dashboard";
import { CHART_COLORS, echarts } from "../charts/echarts";
import userEvent from "@testing-library/user-event";
import { buildDashboard, jiraRisk, jiraTool, serveDashboard, smartsheetTool, type Period } from "../test/fixtures/dashboard";
import { renderApp } from "../test/renderApp";
import { dailyOption, monthDay } from "./activity/barOptions";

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
  it("draws both top-10 lists as bar buttons, longest first, with the full name as a tooltip [A5-11]", async () => {
    open();
    const jira = await region("Jira 스페이스별 활동 (상위 10)");
    const bars = within(jira).getAllByRole("button");
    expect(bars.map((bar) => bar.textContent)).toEqual(["스페이스 가25", "스페이스 나15"]);
    expect(bars[0]).toHaveAttribute("title", "스페이스 가");
    expect(bars[0].querySelector("i")).toHaveStyle({ width: "100%" });
    expect(bars[1].querySelector("i")).toHaveStyle({ width: "60%" });
    const ss = await region("Smartsheet 시트별 활동 (상위 10)");
    expect(within(ss).getByRole("button", { name: "시트 가60" })).toHaveAttribute("aria-haspopup", "dialog");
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
    expect(within(jira).queryByRole("button")).not.toBeInTheDocument();
  });
});

describe("activity page #12 daily bars", () => {
  it("renders a bar series, not a line, with M/D x labels [A5-12]", async () => {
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
  it("lists names with 마지막 활동 or 기록 없음, counted in the title [A5-13]", async () => {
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
  it("sits in the right Smartsheet column with the Jira risk table on the left [f5 v0.0.5-1차-5 f5-2차-3]", async () => {
    open();
    const card = await region("Smartsheet 리스크 표시 작업");
    const cells = [...(card.parentElement as HTMLElement).children];
    expect(cells).toHaveLength(2);
    expect(cells[1]).toBe(card);
    expect(cells[0]).toBe(await region("Jira 주의 티켓"));
  });

  it("shows 작업 · 시트 · R/O with the description in the tooltip", async () => {
    open();
    const card = await region("Smartsheet 리스크 표시 작업");
    expect(within(card).getByTestId("risk-count")).toHaveTextContent("1");
    expect(within(card).getByRole("columnheader", { name: "리스크 작업" })).toBeInTheDocument();
    const badge = within(card).getByText("R");
    expect(badge).toHaveAttribute("title", "합성 설명");
    expect(within(card).getByText("일정")).toBeInTheDocument();
  });

  it("shows the top 6 and 전체 보기 (n), with 「-」 for a missing R/O [A5-14]", async () => {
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
    expect(within(card).getByRole("button", { name: "전체 보기 (9)" })).toBeInTheDocument();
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

describe("activity page Jira risk table [f5-2차-3]", () => {
  it("heads with the count and 기한 지난 미완료 n (MM-DD 기준)", async () => {
    open();
    const card = await region("Jira 주의 티켓");
    expect(within(card).getByTestId("jira-risk-count")).toHaveTextContent("1");
    expect(card).toHaveTextContent("주의 티켓 1");
    expect(screen.getByRole("main").textContent).not.toContain("Jira 리스크");
    expect(screen.getByRole("main").textContent).not.toContain("리스크 티켓");
    expect(screen.getByRole("main")).toHaveTextContent("Smartsheet 리스크 표시 작업");
    expect(card).toHaveTextContent("기한 지난 미완료 803 (12-10 기준)");
    expect(within(card).getAllByRole("columnheader").map((cell) => cell.textContent).filter(Boolean)).toEqual([
      "프로젝트",
      "티켓",
      "담당자",
      "기한",
      "지난 일수",
      "우선순위",
    ]);
    const link = within(card).getByRole("link", { name: "ABC-1" });
    expect(link).toHaveAttribute("href", "https://example-jira.test/browse/ABC-1");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noreferrer");
    expect(within(card).getByText("5일")).toHaveClass("text-bad-ink");
  });

  it("shows 6 rows, 전체 보기 (n), a flag mark and 「-」 for no due date", async () => {
    open((period) =>
      buildDashboard(period, {
        risk_jira: [
          ...Array.from({ length: 6 }, (_, index) => jiraRisk(index + 1)),
          jiraRisk(7, { due: null, overdue_days: null, flagged: true, priority: null }),
        ],
      }),
    );
    const card = await region("Jira 주의 티켓");
    expect(within(card).getAllByRole("row")).toHaveLength(7);
    await userEvent.click(within(card).getByRole("button", { name: "전체 보기 (7)" }));
    const last = within(card).getAllByRole("row")[7];
    expect(within(last).getByLabelText("깃발")).toHaveTextContent("🚩");
    expect(last).toHaveTextContent("ABC-7");
    expect(within(last).getAllByText("-")).toHaveLength(3);
  });

  it("opens the side panel from a row and not from the ticket link", async () => {
    open();
    const card = await region("Jira 주의 티켓");
    await userEvent.click(within(card).getByRole("link", { name: "ABC-1" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await userEvent.click(within(card).getByText("스페이스 가"));
    const panel = await screen.findByRole("dialog");
    expect(panel).toHaveAccessibleName("합성 리스크 1");
    expect(panel).toHaveTextContent("Jira 주의 티켓, 스페이스 가");
    for (const text of ["담당자사용자 02", "기한2026-12-05 (5일 지남)", "상태진행 중", "최근 활동2026-12-09", "우선순위High"]) {
      expect(panel).toHaveTextContent(text);
    }
  });

  it("shows 「-」 counts when Jira failed and 해당 없음 for an empty list", async () => {
    open((period) => buildDashboard(period, { risk_jira: [], risk_jira_total: null }));
    const card = await region("Jira 주의 티켓");
    expect(card).toHaveTextContent("해당 없음");
    expect(card).not.toHaveTextContent("기한 지난 미완료");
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
