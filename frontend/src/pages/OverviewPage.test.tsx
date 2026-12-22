import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http } from "msw";
import { describe, expect, it } from "vitest";
import type { Dashboard, Person, PersonTool, ReclaimedAccount, ToolStatus } from "../api/dashboard";
import { CHART_COLORS } from "../charts/echarts";
import { buildDashboard, jiraTool, serveDashboard, smartsheetTool, type Period } from "../test/fixtures/dashboard";
import { renderApp } from "../test/renderApp";
import { fail, server } from "../test/server";

const PATH = "/?from=2026-12-01&to=2026-12-10";

function open(build?: (period: Period) => Dashboard) {
  const requests = serveDashboard(build);
  renderApp(PATH);
  return requests;
}

const region = (name: string) => screen.findByRole("region", { name });

const removed = (name: string, overrides: Partial<ReclaimedAccount>): ReclaimedAccount => ({
  name,
  email: `${name}@example.test`,
  day: "2026-12-08",
  prev_day: "2026-12-07",
  kind: "changed",
  reason: "inactive",
  changed_at: null,
  detail: null,
  source: "snapshot",
  actor: null,
  last: null,
  ...overrides,
});

const PREV = { from: "2026-11-21", to: "2026-11-30" };

const cell = (used: boolean, last: string | null, count: number): PersonTool => ({ used, last, count, units: [] });

const person = (name: string, j: PersonTool | null, s: PersonTool | null): Person => ({
  name,
  email: `${name}@example.test`,
  j,
  s,
});

const tenPersons: Person[] = [
  person("p01", cell(true, "2026-12-09", 30), cell(true, "2026-12-10", 20)),
  person("p02", cell(true, "2026-12-08", 10), cell(true, "2026-12-08", 5)),
  person("p03", cell(true, "2026-12-07", 12), null),
  person("p04", cell(true, "2026-12-06", 8), cell(false, "2026-10-01", 0)),
  person("p05", cell(true, "2026-12-05", 3), null),
  person("p06", cell(true, "2026-12-04", 2), null),
  person("p07", cell(false, null, 0), cell(true, "2026-12-03", 10)),
  person("p08", cell(false, "2026-11-20", 0), null),
  person("p09", cell(false, "2026-08-01", 0), cell(false, "2026-09-01", 0)),
  person("p10", null, cell(false, null, 0)),
];

const withPersons = (period: Period) => buildDashboard(period, { persons: tenPersons });

describe("overview #23 number cards", () => {
  it("adds both tools and compares the usage rate with one more request for the previous period [f5-2차-8 A5-23]", async () => {
    const requests = open((period) =>
      buildDashboard(period, {
        tools: {
          jira: jiraTool(period, period.from === PREV.from ? { used: 4, unused: 8 } : {}),
          smartsheet: smartsheetTool(period),
        },
      }),
    );
    expect(await region("두 도구 계정")).toHaveTextContent("22사용 14, 미사용 8");
    const rate = await region("사용률");
    await waitFor(() => expect(rate).toHaveTextContent("64%▲ 19%p (직전 10일)"));
    expect(requests).toContainEqual(PREV);
    expect(await region("활동 건수")).toHaveTextContent("100직전과 같음");
    expect(await region("1인당 활동")).toHaveTextContent("7건▼ 3건 (직전 10일)");
  });

  it("shows - only on the delta lines when the previous period fails [f5-2차-8]", async () => {
    serveDashboard();
    server.use(
      http.get("*/api/usage/dashboard/", ({ request }) =>
        new URL(request.url).searchParams.get("from") === PREV.from ? fail(500, "SERVER_ERROR", "서버 오류") : undefined,
      ),
    );
    renderApp(PATH);
    expect(await region("두 도구 계정")).toHaveTextContent("22사용 14, 미사용 8");
    const rate = await region("사용률");
    await waitFor(() => expect(rate).toHaveTextContent(/^사용률64%-67%/));
    expect(await region("활동 건수")).toHaveTextContent(/^활동 건수100-Jira/);
  });
});

const BIG = (period: Period) =>
  buildDashboard(period, {
    tools: {
      jira: jiraTool(period, { accounts: 115, used: 77, unused: 38, items: 4122, account_items: 4120, per_person: 54 }),
      smartsheet: smartsheetTool(period, { accounts: 45, used: 15, unused: 30, items: 2442, account_items: 2440, per_person: 163 }),
    },
  });

const partWidth = (card: HTMLElement, tool: string) =>
  (card.querySelector(`[data-part="${tool}"]`) as HTMLElement | null)?.style.width ?? null;

describe("overview #23 Jira : Smartsheet compare strips", () => {
  it("splits the accounts bar by account count with both numbers [f5-2차-7 A5-23]", async () => {
    open(BIG);
    const card = await region("두 도구 계정");
    const strip = within(card).getByRole("group", { name: "계정 도구별" });
    expect(strip).toHaveTextContent("Jira 115Smartsheet 45");
    expect(partWidth(card, "jira")).toBe(`${(115 / 160) * 100}%`);
    expect(partWidth(card, "smartsheet")).toBe(`${(45 / 160) * 100}%`);
  });

  it("puts two usage rings with 사용 ÷ 계정 lines in the rate card [f5-2차-7]", async () => {
    open(BIG);
    const card = await region("사용률");
    expect(card).toHaveTextContent(/^사용률58%/);
    expect(within(card).getByRole("img", { name: "Jira 사용률 67%" })).toBeInTheDocument();
    expect(within(card).getByRole("img", { name: "Smartsheet 사용률 33%" })).toBeInTheDocument();
    expect(card).toHaveTextContent("사용 ÷ 계정Jira 77/115Smartsheet 15/45");
  });

  it("draws two trend lines on one scale and splits the activity bar into tickets and rows [f5-2차-7]", async () => {
    open(BIG);
    const card = await region("활동 건수");
    const spark = within(card).getByRole("img", { name: "활동 추세 Jira와 Smartsheet" });
    expect(spark.querySelectorAll("polyline")).toHaveLength(2);
    expect(spark.querySelector('[data-series="jira"]')).not.toBeNull();
    expect(spark.querySelector('[data-series="smartsheet"]')).not.toBeNull();
    expect(card).toHaveTextContent("Jira 4,122 티켓Smartsheet 2,442 행");
    expect(partWidth(card, "jira")).toBe(`${(4122 / 6564) * 100}%`);
  });

  it("shows per-person bars from per_person with the bigger one bold and 100% long [f5-2차-7]", async () => {
    open(BIG);
    const card = await region("1인당 활동");
    expect(card).toHaveTextContent("Jira54건Smartsheet163건");
    expect(within(card).getByText("163건")).toHaveClass("font-extrabold");
    expect(within(card).getByText("54건")).not.toHaveClass("font-extrabold");
    expect(partWidth(card, "smartsheet")).toBe("100%");
    expect(partWidth(card, "jira")).toBe(`${(54 / 163) * 100}%`);
  });

  it("totals per-person from account items over used, not from items [A5-23]", async () => {
    open(BIG);
    const card = await region("1인당 활동");
    expect(card).toHaveTextContent(`${Math.floor(((4120 + 2440) * 2 + 92) / 184)}건`);
    expect(card.querySelector(".text-3xl")).toHaveTextContent("71건");
  });

  it("bolds neither per-person value when both are equal", async () => {
    open((period) =>
      buildDashboard(period, {
        tools: {
          jira: jiraTool(period, { used: 10, account_items: 100, per_person: 10 }),
          smartsheet: smartsheetTool(period, { used: 5, account_items: 50, per_person: 10 }),
        },
      }),
    );
    const card = await region("1인당 활동");
    const values = within(card).getAllByText("10건");
    expect(values).toHaveLength(2);
    values.forEach((value) => expect(value).not.toHaveClass("font-extrabold"));
  });

  it("shows per-tool deltas in a tooltip when the strip is hovered or focused", async () => {
    open((period) =>
      buildDashboard(period, {
        tools: {
          jira: jiraTool(period, period.from === PREV.from ? { items: 30 } : {}),
          smartsheet: smartsheetTool(period, period.from === PREV.from ? { items: 70 } : {}),
        },
      }),
    );
    const card = await region("활동 건수");
    const strip = within(card).getByRole("group", { name: "활동 건수 도구별" });
    expect(within(card).queryByRole("tooltip")).not.toBeInTheDocument();
    await userEvent.hover(strip);
    await waitFor(() =>
      expect(within(card).getByRole("tooltip")).toHaveTextContent("직전 10일 대비Jira ▲ 10Smartsheet ▼ 10"),
    );
    await userEvent.unhover(strip);
    expect(within(card).queryByRole("tooltip")).not.toBeInTheDocument();
    strip.focus();
    expect(await within(card).findByRole("tooltip")).toHaveTextContent("Jira ▲ 10");
    expect(strip).toHaveAttribute("aria-describedby", within(card).getByRole("tooltip").id);
  });

  it("keeps the strips readable when one tool is not collected", async () => {
    open((period) => buildDashboard(period, { tools: { jira: null, smartsheet: smartsheetTool(period) } }));
    const accounts = await region("두 도구 계정");
    expect(accounts).toHaveTextContent("Jira -Smartsheet 10");
    expect(partWidth(accounts, "jira")).toBeNull();
    expect(partWidth(accounts, "smartsheet")).toBe("100%");
    const rate = await region("사용률");
    expect(within(rate).getByRole("img", { name: "Jira 사용률 -" })).toBeInTheDocument();
    expect(rate).toHaveTextContent("Jira -Smartsheet 6/10");
    const perPerson = await region("1인당 활동");
    expect(perPerson).toHaveTextContent("Jira-Smartsheet10건");
    expect(within(perPerson).getByText("10건")).toHaveClass("font-extrabold");
    const spark = within(await region("활동 건수")).getByRole("img", { name: "활동 추세 Jira와 Smartsheet" });
    expect(spark.querySelectorAll("polyline")).toHaveLength(1);
  });
});

describe("overview #24 two-tool cross", () => {
  it("counts people into the four cells and sends the none cell to the people filter [f5-2차-3 A5-24]", async () => {
    serveDashboard(withPersons);
    const router = renderApp(PATH);
    const card = await region("두 도구 교차");
    expect(card).toHaveTextContent("사람 10명");
    expect(within(card).getAllByRole("button").map((button) => button.textContent)).toEqual([
      "2둘 다 사용",
      "4Jira만",
      "1Smartsheet만",
      "3둘 다 미사용 → 1순위 검토",
    ]);
    await userEvent.click(within(card).getByRole("button", { name: "3둘 다 미사용 → 1순위 검토" }));
    expect(router.state.location.pathname).toBe("/people");
    expect(router.state.location.search).toBe("?from=2026-12-01&to=2026-12-10&f=idle");
  });
});

describe("overview #25 daily area", () => {
  it("draws both series without rings and opens the day panel of the bigger tool [f5-2차-7 A5-25]", async () => {
    open();
    const card = await region("일별 활동");
    expect(within(card).queryByRole("img", { name: /사용률/ })).not.toBeInTheDocument();
    expect(card).not.toHaveTextContent("사용률");
    await userEvent.click(within(card).getByRole("button", { name: "12/1 Jira 3, Smartsheet 4" }));
    expect(await screen.findByRole("dialog")).toHaveTextContent("12월 1일 (화) Smartsheet 활동");
  });
});

describe("overview #26 reclaim card", () => {
  it("shows the four totals and 직전 미사용 → 지금 미사용 per tool [f5-2차-6 A5-26]", async () => {
    open();
    const card = await region("계정 회수");
    expect(card).toHaveTextContent("직전 10일 → 최근 10일");
    expect(card).toHaveTextContent("회수 대상5회수2신규2남은 대상8");
    expect(card).toHaveTextContent("Jira3 → 4");
    expect(card).toHaveTextContent("Smartsheet2 → 4");
    expect(card).toHaveTextContent("회수 = 회수 대상 중 지금 계정 목록에 없는 계정");
  });

  it("shows - and the note when the history is short [f5-2차-6 A4-16]", async () => {
    open((period) =>
      buildDashboard(period, {
        tools: {
          jira: jiraTool(period, {
            reclaim: {
              target: null,
              reclaimed: null,
              new: null,
              remaining: 4,
              note: "이 길이(10일)는 시작일 2026-12-20 부터 표시",
              reclaimed_list: [],
              new_list: [],
            },
          }),
          smartsheet: smartsheetTool(period),
        },
        reclaim_total: { target: null, reclaimed: null, new: null, remaining: 8 },
      }),
    );
    const card = await region("계정 회수");
    expect(card).toHaveTextContent("회수 대상-회수-신규-남은 대상8");
    expect(card).toHaveTextContent("Jira: 이 길이(10일)는 시작일 2026-12-20 부터 표시");
    expect(card).toHaveTextContent("Jira- → 4");
  });
});

describe("overview #27 project bars", () => {
  it("draws bars against the top unit with one strip piece per status child [f5-2차-5 A5-27 A4-7]", async () => {
    open();
    const jira = await region("Jira 프로젝트");
    expect(jira).toHaveTextContent("할 일진행 중완료막대 길이 = 활동 티켓");
    const rows = within(within(jira).getByRole("table")).getAllByRole("row");
    expect(rows.map((row) => row.textContent)).toEqual([
      "프로젝트활동과 상태활동참여자최근 활동",
      "스페이스 가254명오늘›",
      "스페이스 나152명9일 전›",
    ]);
    const first = within(rows[1]).getByRole("img", { name: "진행 중 10, 완료 15" });
    expect(first).toHaveStyle({ width: "100%" });
    expect(first.children).toHaveLength(2);
    const second = within(rows[2]).getByRole("img", { name: "할 일 15" });
    expect(second).toHaveStyle({ width: "60%" });
    expect(second.children).toHaveLength(1);
    expect(jira).toHaveTextContent("활동 없는 스페이스 1개는 빠짐");
    const ss = await region("Smartsheet 시트");
    expect(within(within(ss).getByRole("table")).getAllByRole("row").map((row) => row.textContent)).toEqual([
      "시트활동과 상태활동참여자최근 활동",
      "시트 가605명1일 전›",
    ]);
    expect(ss).toHaveTextContent("활동 없는 시트 1개는 빠짐");
    expect(within(jira).queryByRole("button", { name: /전체 보기|접기/ })).not.toBeInTheDocument();
  });

  it("opens the participant panel with Enter on a row [f5-2차-5]", async () => {
    open();
    const jira = await region("Jira 프로젝트");
    within(within(jira).getByRole("table")).getAllByRole("row")[1].focus();
    await userEvent.keyboard("{Enter}");
    expect(await screen.findByRole("dialog")).toHaveTextContent("스페이스 가");
  });

  it("cuts to 5 rows with 전체 보기 (7) and 접기 [f5-2차-5 A4-7]", async () => {
    const tree = Array.from({ length: 7 }, (_, index) => ({
      id: `j:${index + 1}`,
      name: `스페이스 ${index + 1}`,
      value: 70 - index,
      people: 1,
      last_days: 0,
      children: [],
    }));
    open((period) =>
      buildDashboard(period, {
        tools: { jira: jiraTool(period, { tree, quiet: [] }), smartsheet: smartsheetTool(period) },
      }),
    );
    const jira = await region("Jira 프로젝트");
    const table = within(jira).getByRole("table");
    expect(within(table).getAllByRole("row")).toHaveLength(6);
    expect(jira).not.toHaveTextContent("활동 없는");
    const more = within(jira).getByRole("button", { name: "전체 보기 (7)" });
    await userEvent.click(more);
    expect(within(table).getAllByRole("row")).toHaveLength(8);
    expect(more).toHaveAccessibleName("접기");
  });

  it("says 해당 데이터 없음 for an empty tree", async () => {
    open((period) =>
      buildDashboard(period, { tools: { jira: jiraTool(period, { tree: [] }), smartsheet: smartsheetTool(period) } }),
    );
    expect(await region("Jira 프로젝트")).toHaveTextContent("해당 데이터 없음");
  });
});

describe("overview #28 - #30 spread cards", () => {
  it("finds the 80% point, the unused spans and the weekday sums [f5-2차-4 A5-28 A5-29 A5-30]", async () => {
    open(withPersons);
    const spread = await region("활동 집중도");
    expect(within(spread).getByRole("img", { name: "상위 4명이 활동의 80%" })).toBeInTheDocument();
    expect(spread).toHaveTextContent("사용 7명");
    const idle = await region("미사용 기간 분포");
    expect(idle).toHaveTextContent("미사용 3명");
    expect(within(idle).getAllByRole("button").map((bar) => bar.getAttribute("aria-label"))).toEqual([
      "1~30일 1명",
      "31~60 0명",
      "61~90 0명",
      "90일+ 1명",
      "기록 전 1명",
    ]);
    const idleSum = within(idle)
      .getAllByRole("button")
      .reduce((sum, bar) => sum + Number((bar.getAttribute("aria-label") ?? "").match(/(\d+)명$/)?.[1]), 0);
    const unusedPeople = tenPersons.filter((one) => one.j?.used !== true && one.s?.used !== true).length;
    expect(idleSum).toBe(unusedPeople);
    expect(idle).toHaveTextContent("기록 전 = 활동 기록 시작(2026-01-01) 전부터 안 씀");
    const week = await region("요일 리듬");
    const pairs = within(week)
      .getAllByRole("img")
      .map((bar) => (bar.getAttribute("aria-label") ?? "").match(/\d+/g)?.map(Number) ?? []);
    const total = pairs.reduce((sum, [jira, smartsheet]) => sum + jira + smartsheet, 0);
    expect(total).toBe(23 + 27);
  });

  it("asks for 7 days or more on the weekday card [A5-30]", async () => {
    serveDashboard();
    renderApp("/?from=2026-12-01&to=2026-12-05");
    expect(await region("요일 리듬")).toHaveTextContent("7일 이상 기간에서 보입니다");
  });
});

describe("overview #5 level table", () => {
  it("compares the levels side by side with 구분 in the middle [A5-5]", async () => {
    open();
    const card = await region("단계별 비교");
    const rows = within(card)
      .getAllByRole("row")
      .map((row) => row.textContent);
    expect(rows).toEqual([
      "Jira구분Smartsheet",
      "전체활동비율전체활동비율",
      "6467%스페이스 : 워크스페이스3267%",
      "6467%프로젝트 : 시트9556%",
      "12867%계정10660%",
      "40티켓 : 행 활동60",
    ]);
  });

  it("says 데이터 없음 when a tool has no data", async () => {
    open((period) =>
      buildDashboard(period, {
        tools: { jira: jiraTool(period), smartsheet: null },
        S: { at: null, error: "Smartsheet 토큰 오류", stale: null, last_run: null, fill_error: null },
      }),
    );
    const card = await region("단계별 비교");
    expect(within(card).getAllByText("데이터 없음")).toHaveLength(4);
  });
});

describe("overview #6 reclaim detail", () => {
  it("shows four cells per tool and the 직전 / 조회 periods [A5-6]", async () => {
    open();
    const card = await region("계정 회수 상세");
    expect(card).toHaveTextContent("직전 11.21-11.30 / 조회 12.01-12.10");
    const jira = within(card).getByRole("region", { name: "Jira 회수" });
    expect(jira).toHaveTextContent("회수 대상3회수1신규2남은 대상4");
    const ss = within(card).getByRole("region", { name: "Smartsheet 회수" });
    expect(ss).toHaveTextContent("회수 대상2회수1신규0남은 대상4");
  });

  it("shows the reclaimed and new tables with the three kinds of 회수일 [A4-5 A5-6]", async () => {
    open((period) =>
      buildDashboard(period, {
        tools: {
          jira: jiraTool(period, {
            reclaim: {
              ...jiraTool(period).reclaim,
              reclaimed_list: [
                removed("사용자 01", {}),
                removed("사용자 02", { day: "2026-12-09", prev_day: "2026-12-05", reason: null, last: "2026-12-10" }),
                removed("사용자 03", { day: null, prev_day: null, reason: null, last: "2026-11-25" }),
              ],
            },
          }),
          smartsheet: smartsheetTool(period),
        },
      }),
    );
    const card = await region("계정 회수 상세");
    const jira = within(card).getByRole("region", { name: "Jira 회수" });
    const [reclaimed, added] = within(jira).getAllByRole("table");
    expect(within(reclaimed).getAllByRole("row").map((row) => row.textContent)).toEqual([
      "이름회수일이유바꾼 사람최근 활동",
      "사용자 0112-08비활성화-활동 없음",
      "사용자 0212-06 ~ 12-09 사이--오늘",
      "사용자 03---15일 전",
    ]);
    expect(within(added).getAllByRole("row").map((row) => row.textContent)).toEqual(["이름들어온 날", "사용자 1112-09"]);
    const ss = within(card).getByRole("region", { name: "Smartsheet 회수" });
    const [ssReclaimed, ssAdded] = within(ss).getAllByRole("table");
    expect(within(ssReclaimed).getAllByRole("row")[1]).toHaveTextContent("사용자 0812-06 11:30계정 종류 변경-12일 전");
    expect(ssAdded).toHaveTextContent("없음");
  });

  it("splits 비활성화 and 삭제 rows and shows detail and who changed it [f5-2차-1]", async () => {
    open((period) =>
      buildDashboard(period, {
        tools: {
          jira: jiraTool(period, {
            reclaim: {
              ...jiraTool(period).reclaim,
              reclaimed_list: [
                removed("사용자 01", { detail: "User updated", source: "audit", actor: "관리자 김" }),
                removed("사용자 02", { kind: "removed", reason: "deleted" }),
              ],
            },
          }),
          smartsheet: smartsheetTool(period),
        },
      }),
    );
    const card = await region("계정 회수 상세");
    const jira = within(card).getByRole("region", { name: "Jira 회수" });
    const [reclaimed] = within(jira).getAllByRole("table");
    const rows = within(reclaimed).getAllByRole("row").map((row) => row.textContent);
    expect(rows[1]).toBe("사용자 0112-08비활성화User updated관리자 김활동 없음");
    expect(rows[2]).toBe("사용자 0212-08삭제-활동 없음");
  });

  it("shows 5 rows and 전체 보기 (n) / 접기 for the rest [A4-7]", async () => {
    const many = Array.from({ length: 7 }, (_, index) => removed(`사용자 ${20 + index}`, {}));
    open((period) =>
      buildDashboard(period, {
        tools: {
          jira: jiraTool(period, { reclaim: { ...jiraTool(period).reclaim, reclaimed_list: many } }),
          smartsheet: smartsheetTool(period),
        },
      }),
    );
    const jira = within(await region("계정 회수 상세")).getByRole("region", { name: "Jira 회수" });
    const [reclaimed] = within(jira).getAllByRole("table");
    expect(within(reclaimed).getAllByRole("row")).toHaveLength(6);
    const more = within(jira).getByRole("button", { name: "전체 보기 (7)" });
    await userEvent.click(more);
    expect(within(reclaimed).getAllByRole("row")).toHaveLength(8);
    expect(more).toHaveAccessibleName("접기");
    expect(more).toHaveAttribute("aria-expanded", "true");
  });

  it("shows - and the note in a dashed box when history is short [A4-16]", async () => {
    open((period) =>
      buildDashboard(period, {
        tools: {
          jira: jiraTool(period, {
            reclaim: {
              target: null,
              reclaimed: null,
              new: null,
              remaining: 4,
              note: "이 길이(10일)는 시작일 2026-12-20 부터 표시",
              reclaimed_list: [],
              new_list: [],
            },
          }),
          smartsheet: smartsheetTool(period),
        },
      }),
    );
    const jira = within(await region("계정 회수 상세")).getByRole("region", { name: "Jira 회수" });
    expect(jira).toHaveTextContent("회수 대상-회수-신규-남은 대상4");
    expect(within(jira).getByText("이 길이(10일)는 시작일 2026-12-20 부터 표시")).toHaveClass("border-dashed");
  });
});

describe("overview #7 collect status strip [f5 v0.0.5-1차-6]", () => {
  const strip = async () => within(await region("수집 상태")).getByRole("button");

  async function openStatus() {
    await userEvent.click(await strip());
    return screen.findByRole("dialog", { name: "수집 상태" });
  }

  it("shows one line per tool with the dot, the state word and the last success time", async () => {
    const at = Date.UTC(2026, 11, 17, 0, 20);
    const stale: ToolStatus = { at, error: null, stale: "Smartsheet 갱신 지연", last_run: null, fill_error: null };
    const failed: ToolStatus = { at: null, error: "Jira 인증 실패", stale: null, last_run: null, fill_error: null };
    serveDashboard((period) => buildDashboard(period, { J: failed, S: stale }));
    renderApp(PATH);
    const button = await strip();
    await waitFor(() => expect(button).toHaveTextContent("Jira 수집 전/실패 -"));
    expect(button).toHaveTextContent("Smartsheet 갱신 지연 09:20");
    expect(button).not.toHaveTextContent("·");
    expect(within(button).getAllByTestId("status-dot").map((dot) => dot.getAttribute("data-state"))).toEqual([
      "error",
      "stale",
    ]);
    expect(button).toHaveAttribute("aria-haspopup", "dialog");
  });

  it("opens the side panel from the keyboard and returns the focus on Esc", async () => {
    open();
    const button = await strip();
    await waitFor(() => expect(button).toHaveTextContent("Jira 정상 09:20"));
    button.focus();
    await userEvent.keyboard("{Enter}");
    const panel = await screen.findByRole("dialog", { name: "수집 상태" });
    expect(within(panel).getByRole("button", { name: "닫기" })).toHaveFocus();
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(button).toHaveFocus();
  });

  it("shows the reference time, the last run and the delay notice per tool in the panel [A5-7]", async () => {
    const started = Date.UTC(2026, 11, 17, 0, 20);
    const jiraState: ToolStatus = {
      at: started,
      error: null,
      stale: "Jira 갱신 지연: 마지막 성공 09:00(KST)",
      last_run: { kind: "full", status: "ok", started_at: started, finished_at: null, error: null },
      fill_error: null,
    };
    const ssState: ToolStatus = {
      at: null,
      error: null,
      stale: null,
      last_run: { kind: "full", status: "failed", started_at: started, finished_at: null, error: "토큰 만료" },
      fill_error: null,
    };
    serveDashboard((period) => buildDashboard(period, { J: jiraState, S: ssState }));
    renderApp(PATH);
    const panel = await openStatus();
    await waitFor(() => expect(panel).toHaveTextContent("Jira기준 시각2026-12-17 09:20마지막 수집성공 2026-12-17 09:20"));
    expect(panel).toHaveTextContent("Jira 갱신 지연: 마지막 성공 09:00(KST)");
    expect(panel).toHaveTextContent("Smartsheet기준 시각-마지막 수집실패 2026-12-17 09:20, 토큰 만료");
    expect(panel).not.toHaveTextContent("·");
  });

  it("says 기록 없음 without a run", async () => {
    open();
    const panel = await openStatus();
    await waitFor(() => expect(panel).toHaveTextContent("마지막 수집기록 없음"));
  });
});

describe("overview #8 notice lines", () => {
  it("shows 이후 활동만 when history starts after the period and the accounts note [A5-8]", async () => {
    open((period) =>
      buildDashboard(period, {
        tools: {
          jira: jiraTool(period, { history_from: "2026-12-05" }),
          smartsheet: smartsheetTool(period, { history_from: "2026-12-01", accounts_note: "12-09 목록 기준" }),
        },
      }),
    );
    expect(await screen.findByText("Jira: 2026-12-05 이후 활동만")).toBeInTheDocument();
    expect(screen.getByText("Smartsheet: 12-09 목록 기준")).toBeInTheDocument();
    expect(screen.queryByText(/Smartsheet: 2026-12-01 이후/)).not.toBeInTheDocument();
  });

  it("shows no notice when history covers the period", async () => {
    open();
    await region("두 도구 계정");
    expect(screen.queryByText(/이후 활동만/)).not.toBeInTheDocument();
  });
});

describe("overview #16 errors", () => {
  it("shows the error only in the failed tool's places [A5-16]", async () => {
    open((period) =>
      buildDashboard(period, {
        tools: { jira: null, smartsheet: smartsheetTool(period) },
        J: { at: null, error: "Jira 인증 실패", stale: null, last_run: null, fill_error: null },
        reclaim_total: { target: null, reclaimed: null, new: null, remaining: null },
      }),
    );
    expect(within(await region("Jira 프로젝트")).getByRole("alert")).toHaveTextContent(
      "데이터를 불러오지 못했습니다. Jira 인증 실패",
    );
    const detail = await region("계정 회수 상세");
    expect(within(within(detail).getByRole("region", { name: "Jira 회수" })).getByRole("alert")).toBeInTheDocument();
    expect(within(await region("Smartsheet 시트")).queryByRole("alert")).not.toBeInTheDocument();
    expect(await region("두 도구 계정")).toHaveTextContent("10사용 6, 미사용 4");
    const reclaim = await region("계정 회수");
    expect(reclaim).toHaveTextContent("남은 대상-");
    expect(reclaim).not.toHaveTextContent("Jira");
  });

  it("says 두 도구 모두 조회 실패 when both fail [A5-16]", async () => {
    open((period) =>
      buildDashboard(period, {
        tools: { jira: null, smartsheet: null },
        J: { at: null, error: "Jira 인증 실패", stale: null, last_run: null, fill_error: null },
        S: { at: null, error: "Smartsheet 토큰 오류", stale: null, last_run: null, fill_error: null },
        reclaim_total: { target: null, reclaimed: null, new: null, remaining: null },
      }),
    );
    expect(await screen.findByText("데이터를 불러오지 못했습니다. 두 도구 모두 조회 실패")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "두 도구 계정" })).not.toBeInTheDocument();
    expect(await region("수집 상태")).toBeInTheDocument();
  });

  it("shows the reason when the first load fails", async () => {
    server.use(http.get("*/api/usage/dashboard/", () => fail(500, "SERVER_ERROR", "서버 오류")));
    renderApp(PATH);
    expect(await screen.findByText("데이터를 불러오지 못했습니다. 서버 오류")).toBeInTheDocument();
  });

  it("asks for the period in the URL", async () => {
    const requests = open();
    await region("두 도구 계정");
    expect(requests).toContainEqual({ from: "2026-12-01", to: "2026-12-10" });
  });
});

describe("overview v0.0.4 round 2 frame", () => {
  it("has no treemap, path line or tile set [f5-2차-1]", async () => {
    open();
    await region("두 도구 계정");
    const main = screen.getByRole("main");
    expect(main.querySelector("[_echarts_instance_]")).toBeNull();
    expect(within(main).queryByRole("navigation")).not.toBeInTheDocument();
    expect(main).not.toHaveTextContent(/트리맵|크기 = 활동/);
  });

  it("fills the width with 24px sides and stacks rows below 1101px [f5-2차-2 A5-31]", async () => {
    open();
    const main = await screen.findByRole("main");
    expect(main).toHaveClass("px-6");
    expect(main.className).not.toMatch(/max-w-|mx-auto/);
    const rows = [
      (await region("두 도구 계정")).parentElement,
      (await region("두 도구 교차")).parentElement,
      (await region("Jira 프로젝트")).parentElement,
      (await region("활동 집중도")).parentElement,
    ];
    expect(rows.map((row) => row?.className.match(/min-\[1101px\]:grid-cols-\S+/)?.[0])).toEqual([
      "min-[1101px]:grid-cols-4",
      "min-[1101px]:grid-cols-[1fr_1.6fr_1fr]",
      "min-[1101px]:grid-cols-2",
      "min-[1101px]:grid-cols-[1.2fr_1fr_1fr]",
    ]);
    rows.forEach((row) => expect(row?.className).not.toMatch(/\blg:/));
  });

  it("writes every figure label in text colors only, series colors stay on bars and swatches [f5-2차-9]", async () => {
    open(withPersons);
    await region("활동 집중도");
    const main = screen.getByRole("main");
    const textColors = new Set([CHART_COLORS.light.text, CHART_COLORS.light.muted, CHART_COLORS.dark.text, CHART_COLORS.dark.muted]);
    const fills = Array.from(main.querySelectorAll("svg text")).map((text) => text.getAttribute("fill"));
    expect(fills.length).toBeGreaterThan(0);
    expect(fills.filter((fill) => !textColors.has(fill ?? ""))).toEqual([]);
    const seriesText = Array.from(main.querySelectorAll("[class*='text-jira'], [class*='text-ss']")).map((element) =>
      element.closest("[role='region']")?.getAttribute("aria-label"),
    );
    expect(seriesText).toEqual(["계정 회수"]);
  });
});

describe("short previous period [v0.0.41]", () => {
  const shortPrev = (covered: { jira: number; smartsheet: number }) => (period: Period) =>
    buildDashboard(period, {
      prev: { ...PREV, covered },
      tools: {
        jira: jiraTool(period, period.from === PREV.from ? { items: 30 } : {}),
        smartsheet: smartsheetTool(period, period.from === PREV.from ? { items: 60 } : {}),
      },
    });

  it("tags the delta with the days the previous period actually has", async () => {
    open(shortPrev({ jira: 4, smartsheet: 7 }));
    await waitFor(async () => expect(await region("활동 건수")).toHaveTextContent("100▲ 10 (직전 4일)"));
    expect(screen.queryByText(/비교 11-/)).not.toBeInTheDocument();
    const card = await region("활동 건수");
    await userEvent.hover(within(card).getByRole("group", { name: "활동 건수 도구별" }));
    await waitFor(() =>
      expect(within(card).getByRole("tooltip")).toHaveTextContent("직전 10일 대비Jira ▲ 10 (직전 4일)Smartsheet 직전과 같음 (직전 7일)"),
    );
  });

  it("says 직전 기록 없음 when a tool has no record in the previous period", async () => {
    open(shortPrev({ jira: 10, smartsheet: 0 }));
    await waitFor(async () => expect(await region("활동 건수")).toHaveTextContent("100▲ 10 (직전 기록 없음)"));
  });
});
