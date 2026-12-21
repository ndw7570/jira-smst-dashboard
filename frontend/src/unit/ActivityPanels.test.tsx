import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import type { Risk } from "../api/dashboard";
import type { ECElementEvent } from "echarts/core";
import { echarts } from "../charts/echarts";
import { buildDashboard, serveDashboard } from "../test/fixtures/dashboard";
import { dayOf, serveDay } from "../test/fixtures/day";
import { serveUnit, unitOf } from "../test/fixtures/unit";
import { renderApp } from "../test/renderApp";

const PATH = "/activity?from=2026-12-01&to=2026-12-10";

const region = (name: string) => screen.findByRole("region", { name });

async function clickBar(title: string, dataIndex: number) {
  const card = await region(title);
  const element = await within(card).findByRole("img", { name: `${title} 그림` });
  const chart = echarts.getInstanceByDom(element);
  if (!chart) throw new Error("chart missing");
  const value = (chart.getOption() as { series: { data: number[] }[] }).series[0].data[dataIndex];
  act(() => {
    chart.trigger("click", { componentType: "series", dataIndex, value } as unknown as ECElementEvent);
  });
  return value;
}

async function closePanel() {
  await userEvent.keyboard("{Escape}");
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
}

const risk = (index: number, overrides: Partial<Risk> = {}): Risk => ({
  t: `작업 ${index}`,
  sh: "시트 가",
  as: `사용자 0${index}`,
  ro: "R",
  desc: `합성 설명 ${index}`,
  st: "진행 중",
  m: "2026-12-08",
  ...overrides,
});

describe("day panel #20", () => {
  it("opens from a daily bar with one request and shows the bar value as 활동 건수 [A4-11 A5-20]", async () => {
    serveDashboard();
    const requests = serveDay((request) => dayOf("jira", request.day, { items: 3 }));
    renderApp(PATH);

    const value = await clickBar("Jira 일별 활동", 8);

    const panel = await screen.findByRole("dialog");
    expect(panel).toHaveAccessibleName("12월 9일 (수) Jira 활동");
    expect(panel).toHaveTextContent("조회 기간 12.01 - 12.10 중 하루");
    expect(within(panel).getByRole("button", { name: "닫기" })).toHaveFocus();
    await waitFor(() => expect(panel).toHaveTextContent(`활동 건수${value}`));
    expect(panel).toHaveTextContent("활동한 사람2명");
    expect(panel).toHaveTextContent("목록 밖1명");
    const people = within(panel).getByRole("table", { name: "사람" });
    expect(within(people).getAllByRole("row").map((row) => row.textContent)).toEqual([
      "이름활동 건수",
      "사용자 01user012",
      "사용자 02user021",
    ]);
    const units = within(panel).getByRole("table", { name: "스페이스" });
    expect(within(units).getAllByRole("row").map((row) => row.textContent)).toEqual([
      "스페이스참여자활동 건수",
      "스페이스 가2명3›",
    ]);
    expect(requests).toEqual([{ tool: "jira", day: "2026-12-09" }]);
  });

  it("gives the focus to 날짜 고르기 after a bar click [A4-10]", async () => {
    serveDashboard();
    serveDay();
    renderApp(PATH);
    await clickBar("Jira 일별 활동", 8);
    await screen.findByRole("dialog");

    await closePanel();

    const card = await region("Jira 일별 활동");
    expect(within(card).getByRole("combobox", { name: "날짜 고르기" })).toHaveFocus();
  });

  it("opens from 날짜 고르기 with active days only, latest first, and gives the focus back [A4-11]", async () => {
    serveDashboard();
    const requests = serveDay();
    renderApp(PATH);
    const card = await region("Smartsheet 일별 활동");
    const select = within(card).getByRole("combobox", { name: "날짜 고르기" });
    const days = within(select)
      .getAllByRole("option")
      .map((option) => (option as HTMLOptionElement).value);
    expect(days).toEqual([
      "",
      "2026-12-10",
      "2026-12-09",
      "2026-12-08",
      "2026-12-06",
      "2026-12-05",
      "2026-12-04",
      "2026-12-02",
      "2026-12-01",
    ]);

    await userEvent.selectOptions(select, "2026-12-08");

    const panel = await screen.findByRole("dialog");
    expect(panel).toHaveAccessibleName("12월 8일 (화) Smartsheet 활동");
    const units = await within(panel).findByRole("table", { name: "시트" });
    expect(units).toHaveTextContent("시트 가");
    expect(requests).toEqual([{ tool: "smartsheet", day: "2026-12-08" }]);
    await closePanel();
    expect(select).toHaveFocus();
    expect(select).toHaveValue("");
  });

  it("switches to the unit with ‹ date and comes back from the cache [A4-11]", async () => {
    serveDashboard();
    const days = serveDay();
    const units = serveUnit();
    renderApp(PATH);
    await clickBar("Jira 일별 활동", 8);
    const panel = await screen.findByRole("dialog");
    const table = await within(panel).findByRole("table", { name: "스페이스" });

    await userEvent.click(within(table).getByRole("row", { name: /스페이스 가/ }));

    await waitFor(() => expect(panel).toHaveAccessibleName("스페이스 가"));
    expect(panel).toHaveTextContent("Jira 스페이스 · 12.01 - 12.10");
    await waitFor(() => expect(panel).toHaveTextContent("참여자4명"));
    expect(units).toEqual([{ id: "j:1", from: "2026-12-01", to: "2026-12-10" }]);
    expect(panel.className).toMatch(/animate-\[panel-in/);

    await userEvent.click(within(panel).getByRole("button", { name: "‹ 12월 9일" }));

    await waitFor(() => expect(panel).toHaveAccessibleName("12월 9일 (수) Jira 활동"));
    expect(days).toHaveLength(1);
  });

  it("says 이날 활동 없음 for a day without activity", async () => {
    serveDashboard();
    serveDay((request) =>
      dayOf("jira", request.day, { items: 0, people: 0, persons: [], outsiders: 0, units: [] }),
    );
    renderApp(PATH);
    await clickBar("Jira 일별 활동", 8);
    const panel = await screen.findByRole("dialog");
    expect(await within(panel).findByText("이날 활동 없음")).toBeInTheDocument();
    expect(within(panel).queryByRole("table")).not.toBeInTheDocument();
  });

  it("shows 다시 시도 when the day fails", async () => {
    serveDashboard();
    let calls = 0;
    const requests = serveDay((request) => {
      calls += 1;
      return calls === 1 ? null : dayOf("jira", request.day);
    });
    renderApp(PATH);
    await clickBar("Jira 일별 활동", 8);
    const panel = await screen.findByRole("dialog");
    const alert = await within(panel).findByRole("alert");
    expect(alert).toHaveTextContent("하루 활동을 불러오지 못했습니다");

    await userEvent.click(within(alert).getByRole("button", { name: "다시 시도" }));

    await waitFor(() => expect(panel).toHaveTextContent("활동 건수3"));
    expect(requests).toHaveLength(2);
  });

  it("keeps the day in the cache until 새로고침 clears it", async () => {
    const dashboards = serveDashboard();
    const requests = serveDay();
    renderApp(PATH);
    await clickBar("Jira 일별 활동", 8);
    await waitFor(() => expect(requests).toHaveLength(1));
    await closePanel();
    await clickBar("Jira 일별 활동", 8);
    await screen.findByRole("dialog");
    expect(requests).toHaveLength(1);
    await closePanel();

    await userEvent.click(screen.getByRole("button", { name: "새로고침" }));
    await waitFor(() => expect(dashboards).toHaveLength(2));
    await waitFor(() => expect(screen.getByRole("button", { name: "새로고침" })).toBeEnabled());

    await clickBar("Jira 일별 활동", 8);
    await waitFor(() => expect(requests).toHaveLength(2));
  });
});

describe("quiet units #13 · #19", () => {
  it("opens the participants panel with the last activity and that day's people [A4-12]", async () => {
    serveDashboard();
    const requests = serveUnit();
    renderApp(PATH);
    const card = await region("Jira 활동 없는 스페이스 1");
    const row = within(card).getByRole("button", { name: /스페이스 다/ });

    row.focus();
    await userEvent.keyboard("{Enter}");

    const panel = await screen.findByRole("dialog");
    expect(panel).toHaveAccessibleName("스페이스 다");
    expect(await within(panel).findByText("기간 활동 없음 · 마지막 활동 2026-12-05(5일 전)")).toBeInTheDocument();
    const people = within(panel).getByRole("table", { name: "그날 활동한 사람" });
    expect(within(people).getAllByRole("row").map((item) => item.textContent)).toEqual([
      "이름활동 건수",
      "사용자 05user054",
      "사용자 06user061",
    ]);
    expect(panel).not.toHaveTextContent("참여자0명");
    expect(requests).toEqual([{ id: "j:3", from: "2026-12-01", to: "2026-12-10" }]);
    await closePanel();
    expect(row).toHaveFocus();
  });

  it("says 활동 기록 없음 when there is no last day [A4-12]", async () => {
    serveDashboard();
    serveUnit((request) => unitOf(request.id, request.from, request.to, { last_day: null, last_persons: [] }));
    renderApp(PATH);
    const card = await region("Jira 활동 없는 스페이스 1");
    await userEvent.click(within(card).getByRole("button", { name: /스페이스 다/ }));
    const panel = await screen.findByRole("dialog");
    expect(await within(panel).findByText("활동 기록 없음")).toBeInTheDocument();
    expect(within(panel).queryByRole("table")).not.toBeInTheDocument();
  });

  it("keeps 최근 활동 from the tree for a unit with activity in the period", async () => {
    serveDashboard();
    serveUnit((request) =>
      unitOf(request.id, request.from, request.to, {
        last_day: "2026-11-01",
        last_persons: [{ name: "사용자 09", email: "user09@example.test", count: 1 }],
      }),
    );
    renderApp("/?from=2026-12-01&to=2026-12-10");
    const card = await region("Jira 프로젝트");
    await userEvent.click(within(card).getByRole("row", { name: /스페이스 가/ }));
    const panel = await screen.findByRole("dialog");
    await waitFor(() => expect(panel).toHaveTextContent("최근 활동오늘"));
    expect(panel).not.toHaveTextContent("기간 활동 없음");
    expect(panel).not.toHaveTextContent("사용자 09");
  });
});

describe("risk panel #14 · #21", () => {
  it("shows 6 rows, then all with 전체 보기 (n) and back with 접기", async () => {
    serveDashboard((period) => buildDashboard(period, { risk: Array.from({ length: 8 }, (_, index) => risk(index + 1)) }));
    renderApp(PATH);
    const card = await region("Smartsheet 리스크 표시 작업");
    expect(within(card).getAllByRole("row")).toHaveLength(7);
    const more = within(card).getByRole("button", { name: "전체 보기 (8)" });

    await userEvent.click(more);
    expect(within(card).getAllByRole("row")).toHaveLength(9);
    expect(more).toHaveAccessibleName("접기");
    expect(card).not.toHaveTextContent(/외 \d/);
  });

  it("opens from a row without a request and moves to another task of the same sheet [A4-13 A5-21]", async () => {
    serveDashboard((period) =>
      buildDashboard(period, {
        risk: [
          risk(1, { desc: "첫 줄\n둘째 줄", m: "2026-12-08" }),
          risk(2, { sh: "시트 나" }),
          risk(3, { ro: "O", st: "", as: "", m: null, desc: "" }),
        ],
      }),
    );
    const units = serveUnit();
    const days = serveDay();
    renderApp(PATH);
    const card = await region("Smartsheet 리스크 표시 작업");
    const row = within(card).getByRole("row", { name: /작업 1/ });

    row.focus();
    await userEvent.keyboard("{Enter}");

    const panel = await screen.findByRole("dialog");
    expect(panel).toHaveAccessibleName("작업 1");
    expect(panel).toHaveTextContent("Smartsheet 리스크 · 시트 가");
    const fields = within(panel).getByRole("list", { name: "리스크 칸" });
    expect(fields).toHaveTextContent("R/OR");
    expect(fields).toHaveTextContent("상태진행 중");
    expect(fields).toHaveTextContent("담당사용자 01");
    expect(fields).toHaveTextContent("마지막 수정2026-12-08 · 2일 전");
    expect(within(fields).getByText(/첫 줄/).textContent).toBe("첫 줄\n둘째 줄");
    const same = within(panel).getByRole("table", { name: "같은 시트 리스크 1건" });
    expect(within(same).getAllByRole("row").map((item) => item.textContent)).toEqual(["작업R/O상태", "작업 3O-›"]);

    await userEvent.click(within(same).getByRole("row", { name: /작업 3/ }));

    await waitFor(() => expect(panel).toHaveAccessibleName("작업 3"));
    const next = within(panel).getByRole("list", { name: "리스크 칸" });
    expect(next).toHaveTextContent("R/OO");
    expect(next).toHaveTextContent("상태-");
    expect(next).toHaveTextContent("담당-");
    expect(next).toHaveTextContent("마지막 수정-");
    expect(next).toHaveTextContent("설명-");
    expect(within(panel).getByRole("table", { name: "같은 시트 리스크 1건" })).toHaveTextContent("작업 1");
    expect(units).toHaveLength(0);
    expect(days).toHaveLength(0);
    await closePanel();
    expect(row).toHaveFocus();
  });
});
