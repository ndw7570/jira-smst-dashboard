import { act, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { R } from "../api/types";
import { clampTipLeft } from "../components/charts/Charts";
import { LIGHT, DARK } from "../components/charts/palette";
import { expectedView, golden, renderApp, serveDashboard } from "../test/charts";
import { captured, chart } from "../test/chartMock";

vi.mock("react-chartjs-2", () => import("../test/chartMock"));

const widened: R = expectedView.widened;
const widenedOut = expectedView.widenedOut.usage3;
const degraded: R = expectedView.degraded;

const STATE_COLORS = ["#0ca30c", "#fab219", "#d03b3b"];

beforeEach(() => captured.clear());

async function tabTo(target: HTMLElement) {
  document.body.focus();
  for (let i = 0; i < 200 && document.activeElement !== target; i += 1) await userEvent.tab();
  expect(target).toHaveFocus();
}

async function openActivity(r: R, overrides = {}) {
  serveDashboard(r, overrides);
  renderApp("/activity");
  await screen.findByRole("region", { name: "프로젝트별 활동량" });
  await screen.findAllByRole("img");
}

function colorsOf(label: string): string[] {
  return chart(label).data.datasets.flatMap((set) =>
    ["backgroundColor", "borderColor"].flatMap((key) => {
      const value = set[key];
      if (value === undefined) return [];
      return (Array.isArray(value) ? value : [value]).map((c) => String(c).toLowerCase());
    }),
  );
}

describe("activity page", () => {
  it("shows four blocks with Jira on the left and Smartsheet on the right", async () => {
    await openActivity(widened);
    for (const name of ["프로젝트별 활동량", "활동 추이", "진행 상태 분포", "방치 · 리스크"]) {
      const block = screen.getByRole("region", { name });
      const jira = within(block).getByTestId("jira");
      const sheet = within(block).getByTestId("smartsheet");
      expect(jira.compareDocumentPosition(sheet) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
    expect(screen.getByText("최근 30일 · 상위 8")).toBeInTheDocument();
  });

  it("draws the top projects with labels cut at 14 characters and tool colors", async () => {
    await openActivity(widened);
    const jira = chart("Jira 프로젝트별 활동량");
    expect(jira.data.labels).toEqual(widenedOut.jira.top.map((t: { label: string }) => t.label));
    expect(jira.data.labels.length).toBeLessThanOrEqual(8);
    const cut = jira.data.labels.find((l) => l.endsWith("…"));
    expect(cut).toHaveLength(14);
    expect(jira.data.datasets[0].data).toEqual(widenedOut.jira.top.map((t: { n: number }) => t.n));
    expect(jira.options.indexAxis).toBe("y");
    expect(colorsOf("Jira 프로젝트별 활동량")).toEqual([LIGHT.jira]);
    expect(colorsOf("Smartsheet 프로젝트별 활동량")).toEqual([LIGHT.smartsheet]);
  });

  it("shows the tooltip with 「외 N명」 and 「미배정 N건」 outside the chart", async () => {
    await openActivity(widened);
    const jira = chart("Jira 프로젝트별 활동량");
    const index = widenedOut.jira.top.findIndex((t: { tip: string[] }) => t.tip.some((l) => l.includes("외 ")));
    const tip = jira.options.plugins.tooltip.callbacks?.label?.({ dataIndex: index });
    expect(tip).toEqual(widenedOut.jira.top[index].tip);
    expect(jira.options.plugins.tooltip.callbacks?.title?.([{ dataIndex: index }])).toBe(widenedOut.jira.top[index].name);
    act(() =>
      jira.options.plugins.tooltip.external?.({
        tooltip: { opacity: 1, title: [widenedOut.jira.top[index].name], body: [{ lines: tip }], caretX: 10, caretY: 20 },
      }),
    );
    const box = screen.getByRole("tooltip");
    expect(box).toHaveTextContent("외 1명");
    expect(box).toHaveTextContent(/미배정 \d+건/);
    act(() => jira.options.plugins.tooltip.external?.({ tooltip: { opacity: 0 } }));
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
  });

  it("uses owners for the Smartsheet tooltip, otherwise modifiers", async () => {
    await openActivity(widened);
    const sheet = chart("Smartsheet 프로젝트별 활동량");
    widenedOut.smartsheet.top.forEach((t: { tip: string[] }, i: number) => {
      expect(sheet.options.plugins.tooltip.callbacks?.label?.({ dataIndex: i })).toEqual(t.tip);
    });
  });

  it("draws the daily trend with the tool color and aux for the second series and a text legend", async () => {
    await openActivity(widened);
    const jira = chart("Jira 활동 추이");
    expect(jira.data.labels).toEqual(widenedOut.jira.trend.labels);
    expect(jira.data.datasets.map((d) => d.label)).toEqual(["생성", "완료"]);
    expect(jira.data.datasets.map((d) => d.data)).toEqual(widenedOut.jira.trend.series.map((s: { data: number[] }) => s.data));
    expect(colorsOf("Jira 활동 추이")).toEqual([LIGHT.jira, LIGHT.aux]);
    const sheet = chart("Smartsheet 활동 추이");
    expect(sheet.data.datasets.map((d) => [d.type, d.label])).toEqual([
      ["bar", "수정 행"],
      ["line", "수정자 수"],
    ]);
    expect(colorsOf("Smartsheet 활동 추이")).toEqual([LIGHT.smartsheet, LIGHT.aux, LIGHT.aux]);
    const block = screen.getByRole("region", { name: "활동 추이" });
    expect(within(block).getByTestId("jira")).toHaveTextContent("생성");
    expect(within(block).getByTestId("jira")).toHaveTextContent("완료");
    expect(within(block).getByTestId("smartsheet")).toHaveTextContent("수정자 수");
  });

  it("draws status donuts: Jira three categories, Smartsheet without zero categories, ordinal ramps", async () => {
    await openActivity(widened);
    const jira = chart("Jira 진행 상태 분포");
    expect(jira.data.labels).toEqual(["할 일", "진행 중", "완료"]);
    expect(colorsOf("Jira 진행 상태 분포")).toEqual([
      LIGHT.ramp.jira.todo,
      LIGHT.ramp.jira.prog,
      LIGHT.ramp.jira.done,
      LIGHT.card,
    ]);
    const sheet = chart("Smartsheet 진행 상태 분포");
    expect(sheet.data.labels).toEqual(widenedOut.smartsheet.dist.labels);
    expect(sheet.data.datasets[0].data).toEqual(widenedOut.smartsheet.dist.data);
    expect((sheet.data.datasets[0].data as number[]).every((n) => n > 0)).toBe(true);
    const tip = sheet.options.plugins.tooltip.callbacks?.label?.({ dataIndex: 0, label: "완료", raw: 3 });
    expect(String(tip)).toMatch(/^완료: 3건 \(\d+%\)$/);
  });

  it("never uses state colors as series colors", async () => {
    await openActivity(widened);
    const all = [...captured.keys()].flatMap(colorsOf);
    expect(all.length).toBeGreaterThan(10);
    STATE_COLORS.forEach((c) => expect(all).not.toContain(c));
  });

  it("lists stale spaces top 6 with 「외 N개」 and the risk table with R/O badges", async () => {
    await openActivity(widened);
    const block = screen.getByRole("region", { name: "방치 · 리스크" });
    const jira = within(block).getByTestId("jira");
    const stale = widenedOut.stale;
    expect(jira).toHaveTextContent(`${stale.count}개 / 전체 ${stale.total}`);
    expect(within(jira).getAllByRole("row")).toHaveLength(7);
    expect(jira).toHaveTextContent(`외 ${stale.more}개`);
    const sheet = within(block).getByTestId("smartsheet");
    const risk = widenedOut.risk;
    expect(within(sheet).getAllByRole("row")).toHaveLength(7);
    expect(sheet).toHaveTextContent(`외 ${risk.more}건`);
    const first = risk.rows[0];
    expect(within(sheet).getAllByText(first.ro)[0]).toHaveAttribute("title", first.title);
    expect(within(sheet).getByText(first.t)).toHaveAttribute("title", first.title);
  });

  it("shows 「-」 and the reason when the risk report failed", async () => {
    await openActivity(degraded);
    const block = screen.getByRole("region", { name: "방치 · 리스크" });
    const sheet = within(block).getByTestId("smartsheet");
    expect(within(sheet).getByTestId("risk-count")).toHaveTextContent(/^-건$/);
    expect(within(sheet).getByRole("alert")).toHaveTextContent("리스크 보고서 조회 실패");
  });

  it("shows 「해당 데이터 없음」 for empty charts", async () => {
    const empty: R = { ...golden, J: { ...golden.J!, issues: [] }, S: { ...golden.S!, rows: [] } };
    await openActivity(empty);
    expect(screen.getAllByText("해당 데이터 없음")).toHaveLength(4);
    expect(captured.has("Jira 프로젝트별 활동량")).toBe(false);
    expect(captured.has("Jira 진행 상태 분포")).toBe(false);
  });

  it("shows the error box in each block of a failed tool", async () => {
    serveDashboard({ ...golden, J: null }, { J: { at: null, error: "아직 수집 전입니다" } });
    renderApp("/activity");
    await screen.findByRole("region", { name: "프로젝트별 활동량" });
    expect(await screen.findAllByText("아직 수집 전입니다", { exact: false })).toHaveLength(4);
    expect(screen.getAllByText("데이터를 불러오지 못했습니다.", { exact: false })).toHaveLength(4);
  });

  it("follows the dark theme with the dark tokens", async () => {
    localStorage.setItem("ix-theme", "dark");
    await openActivity(widened);
    expect(colorsOf("Jira 프로젝트별 활동량")).toEqual([DARK.jira]);
    expect(colorsOf("Smartsheet 활동 추이")).toEqual([DARK.smartsheet, DARK.aux, DARK.aux]);
  });

  it("opens the top projects table with the keyboard and shows what the tooltip shows", async () => {
    await openActivity(widened);
    const block = within(screen.getByRole("region", { name: "프로젝트별 활동량" })).getByTestId("jira");
    const summary = within(block).getByText("표로 보기");
    await tabTo(summary);
    expect(summary.tagName).toBe("SUMMARY");
    expect(summary.parentElement?.firstElementChild).toBe(summary);
    const details = summary.closest("details");
    expect(details).not.toHaveAttribute("open");
    await userEvent.click(summary);
    expect(details).toHaveAttribute("open");
    const table = within(details as HTMLElement).getByRole("table");
    expect(within(table).getAllByRole("row")).toHaveLength(widenedOut.jira.top.length + 1);
    expect(table).toHaveTextContent("외 1명");
    expect(table).toHaveTextContent(/미배정 \d+건/);
    expect(within(table).getByRole("rowheader", { name: widenedOut.jira.top[1].name })).toBeInTheDocument();
  });

  it("offers the daily trend as a table too", async () => {
    await openActivity(widened);
    const block = within(screen.getByRole("region", { name: "활동 추이" })).getByTestId("smartsheet");
    const summary = within(block).getByText("표로 보기");
    await tabTo(summary);
    await userEvent.click(summary);
    expect(summary.closest("details")).toHaveAttribute("open");
    const table = within(summary.closest("details") as HTMLElement).getByRole("table");
    expect(within(table).getAllByRole("columnheader").map((c) => c.textContent)).toEqual(["날짜", "수정 행", "수정자 수"]);
    expect(within(table).getAllByRole("row")).toHaveLength(31);
    const last = widenedOut.smartsheet.trend;
    expect(within(table).getAllByRole("row")[30]).toHaveTextContent(
      `${last.labels[29]}${last.series[0].data[29]}${last.series[1].data[29]}`,
    );
  });
});

describe("tooltip position", () => {
  it("stays right of the caret when it fits", () => {
    expect(clampTipLeft(100, 200, 50, 1000)).toBe(114);
  });

  it("flips left of the caret near the right edge", () => {
    expect(clampTipLeft(700, 200, 100, 1000)).toBe(486);
  });

  it("never goes past the left edge", () => {
    expect(clampTipLeft(50, 300, 20, 360)).toBe(-12);
  });
});
