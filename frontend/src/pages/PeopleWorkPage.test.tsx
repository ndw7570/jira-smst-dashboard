import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http } from "msw";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PeopleWork, PeopleWorkTool, WorkPerson } from "../api/peopleWork";
import { addDays, todayKst } from "../period/period";
import { serveDashboard } from "../test/fixtures/dashboard";
import {
  serveMe,
  servePeopleWork,
  serveWorkTickets,
  sheetUnit,
  workAdmin,
  workPerson,
  workTicket,
  workUnit,
} from "../test/fixtures/peopleWork";
import { renderApp } from "../test/renderApp";
import { fail, operator, server } from "../test/server";

const PERIOD = "from=2026-12-01&to=2026-12-10";

function people(days: number): WorkPerson[] {
  const today = todayKst();
  return [
    workPerson(days, {
      key: "a@example.com",
      name: "가나다",
      email: "a@example.com",
      tools: ["jira", "smartsheet"],
      unit_count: 2,
      task_total: 6,
      todo: 1,
      doing: 2,
      done: 3,
      rate: 50,
      overdue: 2,
      activity: 30,
      activity_jira: 10,
      activity_smartsheet: 20,
      active_days: 4,
      last_activity_day: today,
      units: [
        workUnit({ id: "j:1", name: "합성 스페이스 가", activity: 10, overdue: 2 }),
        sheetUnit({ id: "s:9007199254740001", name: "합성 시트 가", sheet_rate: null, activity: 20 }),
      ],
    }),
    workPerson(days, {
      key: "b@example.com",
      name: "남덕가",
      email: "b@example.com",
      tools: ["jira"],
      unit_count: 1,
      task_total: 9,
      todo: 9,
      doing: 0,
      done: 0,
      rate: 0,
      overdue: 0,
      activity: 12,
      activity_jira: 12,
      activity_smartsheet: 0,
      active_days: 2,
      last_activity_day: addDays(today, -3),
      units: [workUnit({ id: "j:2", name: "합성 스페이스 나", task_total: 9, todo: 9, doing: 0, done: 0, rate: 0, activity: 12 })],
    }),
    workPerson(days, {
      key: "c@example.com",
      name: "라마바",
      email: "c@example.com",
      tools: ["smartsheet"],
      unit_count: 1,
      task_total: null,
      todo: null,
      doing: null,
      done: null,
      rate: null,
      overdue: null,
      activity: 1,
      activity_jira: 0,
      activity_smartsheet: 1,
      active_days: 1,
      last_activity_day: addDays(today, -40),
      units: [sheetUnit({ id: "s:2", name: "합성 시트 A", sheet_rate: 33, activity: 1 })],
    }),
    idlePerson(days),
  ];
}

function idlePerson(days: number): WorkPerson {
  return workPerson(days, {
    key: "d@example.com",
    name: "사바아",
    email: "d@example.com",
    tools: [],
    unit_count: 0,
    task_total: 0,
    todo: 0,
    doing: 0,
    done: 0,
    rate: null,
    overdue: 0,
    activity: 0,
    activity_jira: 0,
    activity_smartsheet: 0,
    active_days: 0,
    last_activity_day: null,
    daily: Array.from({ length: days }, () => 0),
    units: [],
  });
}

function body(days: number, tool: PeopleWorkTool = "all"): PeopleWork {
  const list = people(days).map((person) => ({
    ...person,
    units: person.units.filter((unit) => tool === "all" || unit.tool === tool),
  }));
  return {
    summary: { people_total: 4, people_active: 3, task_total: 15, done_total: 3, rate: 20, overdue: 2 },
    people: list,
  };
}

function smartsheetBody(days: number): PeopleWork {
  const list = people(days).map((person) => ({
    ...person,
    task_total: null,
    todo: null,
    doing: null,
    done: null,
    rate: null,
    overdue: null,
    activity: person.activity_smartsheet,
    activity_jira: 0,
    units: person.units.filter((unit) => unit.tool === "smartsheet"),
  }));
  return {
    summary: { people_total: 4, people_active: 2, task_total: null, done_total: null, rate: null, overdue: null },
    people: list,
  };
}

function open(search = `?${PERIOD}`, build: (days: number, tool: PeopleWorkTool) => PeopleWork = body) {
  serveMe(workAdmin);
  const requests = servePeopleWork(build);
  const router = renderApp(`/people-work${search}`);
  return { requests, router };
}

const personRows = () => screen.getAllByRole("button", { name: /펼치기|접기/ });

const nameOrder = () => personRows().map((button) => button.getAttribute("data-name"));

const headsOf = (table: HTMLElement) =>
  within(within(table).getAllByRole("row")[0])
    .getAllByRole("columnheader")
    .map((cell) => cell.querySelector("[data-head]")?.textContent ?? cell.textContent);

async function loaded() {
  return screen.findByRole("table", { name: "이용자별 프로젝트 현황" });
}

describe("people work tab visibility [f8-1 f8-5 f8-8]", () => {
  it("merges 이용자별 현황 under one 이용자별 프로젝트 현황 tab with two sub menus [f8-14]", async () => {
    serveMe(workAdmin);
    servePeopleWork(body);
    const router = renderApp("/people-work");
    const tabs = await screen.findByRole("navigation", { name: "화면" });
    await within(tabs).findByRole("link", { name: "이용자별 프로젝트 현황" });
    expect(within(tabs).getAllByRole("link").map((link) => [link.textContent, link.getAttribute("href")])).toEqual([
      ["개요", "/"],
      ["활용 현황", "/activity"],
      ["프로젝트 현황", "/projects"],
      ["이용자별 프로젝트 현황", "/people-work"],
      ["계정 관리", "/accounts"],
      ["판단 기준", "/criteria"],
    ]);
    const sub = screen.getByRole("navigation", { name: "이용자별 프로젝트 현황 메뉴" });
    expect(within(sub).getAllByRole("link").map((link) => [link.textContent, link.getAttribute("href")])).toEqual([
      ["맡은 프로젝트", "/people-work"],
      ["이용자 현황", "/people"],
    ]);
    expect(within(sub).getByRole("link", { name: "맡은 프로젝트" })).toHaveAttribute("aria-current", "page");
    await userEvent.click(within(sub).getByRole("link", { name: "이용자 현황" }));
    expect(router.state.location.pathname).toBe("/people");
    const after = screen.getByRole("navigation", { name: "이용자별 프로젝트 현황 메뉴" });
    expect(within(after).getByRole("link", { name: "이용자 현황" })).toHaveAttribute("aria-current", "page");
    expect(within(tabs).getByRole("link", { name: "이용자별 프로젝트 현황" })).toHaveAttribute("data-active", "true");
  });

  it("shows no sub menu on other tabs", async () => {
    serveMe(workAdmin);
    renderApp("/");
    const tabs = await screen.findByRole("navigation", { name: "화면" });
    await within(tabs).findByRole("link", { name: "이용자별 프로젝트 현황" });
    expect(screen.queryByRole("navigation", { name: "이용자별 프로젝트 현황 메뉴" })).not.toBeInTheDocument();
  });

  it.each([
    ["an administrator without the field", { ...operator, tier: "admin" }],
    ["an administrator with the switch off", { ...operator, tier: "admin", people_work_enabled: false }],
    ["an operator even if the field came", { ...operator, people_work_enabled: true }],
  ])("hides the tab and blocks the address for %s", async (_label, me) => {
    serveMe(me);
    const requests = servePeopleWork(body);
    const router = renderApp(`/people-work?${PERIOD}`);
    expect(await screen.findByRole("heading", { name: "개요" })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/");
    const tabs = screen.getByRole("navigation", { name: "화면" });
    expect(within(tabs).queryByRole("link", { name: "이용자별 프로젝트 현황" })).not.toBeInTheDocument();
    expect(within(tabs).getByRole("link", { name: "이용자별 현황" })).toHaveAttribute("href", "/people");
    expect(screen.queryByRole("navigation", { name: "이용자별 프로젝트 현황 메뉴" })).not.toBeInTheDocument();
    expect(requests).toEqual([]);
  });
});

describe("people work page [f8-5 f8-8]", () => {
  it("asks the API with start, end and tool, and shows the four numbers with their lines", async () => {
    const { requests } = open();
    await loaded();
    expect(requests[0]).toEqual({ start: "2026-12-01", end: "2026-12-10", tool: "all" });
    const expected: [string, string, string][] = [
      ["전체 사람", "4명", "계정이 있거나 맡은 작업이나 활동이 있는 사람"],
      ["일한 사람", "3명", "12.01 - 12.10에 활동이 1건 이상"],
      ["Jira 맡은 티켓", "15건", "담당자가 정해진 Jira 티켓"],
      ["Jira 완료율", "20%", "완료 ÷ 맡은 티켓"],
      ["Jira 기한 지난 티켓", "2건", "미완료이고 기한이 오늘 전"],
    ];
    for (const [label, value, line] of expected) {
      const card = screen.getByRole("region", { name: label });
      expect(card).toHaveTextContent(value);
      expect(card).toHaveTextContent(line);
    }
  });

  it("says 최근 30일 when the 30 day preset is chosen", async () => {
    open("");
    await loaded();
    expect(screen.getByRole("region", { name: "일한 사람" })).toHaveTextContent("최근 30일에 활동이 1건 이상");
    expect(screen.getByRole("columnheader", { name: "최근 30일 활동" })).toBeInTheDocument();
  });

  it("has the table columns of the mockup and the stage legend", async () => {
    open();
    const table = await loaded();
    expect(headsOf(table)).toEqual([
      "이름",
      "도구",
      "프로젝트",
      "맡은 티켓",
      "시작일",
      "종료일",
      "기한 지남",
      "단계별 수와 완료율",
      "활동",
      "12.01 - 12.10 활동",
      "마지막 활동",
    ]);
    const legend = screen.getByTestId("stage-legend");
    expect(legend).toHaveTextContent("완료");
    expect(legend).toHaveTextContent("진행 중");
    expect(legend).toHaveTextContent("할 일");
  });

  it("sorts by activity first and opens only the top row at the start", async () => {
    open();
    await loaded();
    expect(nameOrder()).toEqual(["가나다", "남덕가", "라마바", "사바아"]);
    expect(personRows().map((button) => button.getAttribute("aria-expanded"))).toEqual(["true", "false", "false", "false"]);
    expect(screen.getByRole("table", { name: "가나다 Jira 스페이스" })).toBeInTheDocument();
    expect(screen.getByRole("table", { name: "가나다 Smartsheet 시트" })).toBeInTheDocument();
  });

  it("shows the person cells: tags, rate, overdue, 오늘 and n일 전, and - for no rate", async () => {
    open();
    const table = await loaded();
    const rows = within(table).getAllByRole("row").filter((row) => row.getAttribute("data-person") !== null);
    const [first, second, third, fourth] = rows;
    expect(within(first).getByText("가나다")).toBeInTheDocument();
    expect(within(first).getByText("a@example.com")).toBeInTheDocument();
    expect(within(first).getByText("Jira")).toBeInTheDocument();
    expect(within(first).getByText("Smartsheet")).toBeInTheDocument();
    expect(within(first).getByTestId("overdue")).toHaveTextContent("2");
    expect(within(first).getByTestId("rate")).toHaveTextContent("50%");
    expect(within(first).getByTestId("last")).toHaveTextContent("오늘");
    expect(within(first).getByTestId("tasks")).toHaveTextContent("티켓 6건");
    expect(within(first).getByTestId("activity")).toHaveTextContent("티켓 10, 행 20");
    expect(within(second).getByTestId("last")).toHaveTextContent("3일 전");
    expect(within(second).getByTestId("overdue")).toHaveTextContent("0");
    expect(within(second).getByTestId("overdue")).toHaveClass("text-ink-faint");
    expect(within(third).getByTestId("rate")).toHaveTextContent("-");
    expect(within(third).getByTestId("overdue")).toHaveTextContent("-");
    expect(within(fourth).getByText("맡은 티켓 없음")).toBeInTheDocument();
  });

  it("opens several rows by click and by Enter, and closes them again", async () => {
    open();
    await loaded();
    const second = screen.getByRole("button", { name: "남덕가 펼치기" });
    const row = second.closest("tr") as HTMLElement;
    await userEvent.click(within(row).getByText("b@example.com"));
    expect(screen.getByRole("button", { name: "남덕가 접기" })).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("button", { name: "가나다 접기" })).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("table", { name: "남덕가 Jira 스페이스" })).toBeInTheDocument();
    screen.getByRole("button", { name: "남덕가 접기" }).focus();
    await userEvent.keyboard("{Enter}");
    expect(screen.getByRole("button", { name: "남덕가 펼치기" })).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("table", { name: "남덕가 Jira 스페이스" })).not.toBeInTheDocument();
  });

  it("shows the side numbers and the unit tables in the opened row", async () => {
    open();
    await loaded();
    const detail = screen.getByTestId("detail-a@example.com");
    const side = within(detail).getByRole("list", { name: "가나다 요약" });
    expect(side).toHaveTextContent("활동한 날4 / 10일");
    expect(side).toHaveTextContent("활동한 날 평균7.5건");
    expect(side).toHaveTextContent("마지막 활동오늘");
    expect(side).toHaveTextContent("티켓 완료율50%");
    expect(within(detail).getByRole("heading", { name: "Jira 스페이스 1개" })).toBeInTheDocument();
    expect(within(detail).getByRole("heading", { name: "Smartsheet 시트 1개" })).toBeInTheDocument();
    const jira = within(detail).getByRole("table", { name: "가나다 Jira 스페이스" });
    expect(headsOf(jira)).toEqual(["스페이스", "맡은 티켓", "시작일", "종료일", "기한 지남", "단계별 수와 완료율", "활동"]);
    const jiraCells = within(within(jira).getAllByRole("row")[1]).getAllByRole("cell");
    expect(jiraCells[0]).toHaveTextContent("합성 스페이스 가");
    const counts = within(jiraCells[5]).getByRole("group", { name: "합성 스페이스 가 단계별 수" });
    expect(within(counts).getAllByRole("button").map((button) => button.textContent)).toEqual(["완료 2", "진행 중 1", "할 일 1"]);
    const sheet = within(detail).getByRole("table", { name: "가나다 Smartsheet 시트" });
    expect(headsOf(sheet)).toEqual(["시트", "시트 전체 완료율", "활동"]);
    const sheetCells = within(within(sheet).getAllByRole("row")[1]).getAllByRole("cell").map((cell) => cell.textContent);
    expect(sheetCells).toEqual(["합성 시트 가", "-", "20"]);
  });

  it("gives one line instead of a group for a tool with no units", async () => {
    open();
    await loaded();
    await userEvent.click(screen.getByRole("button", { name: "남덕가 펼치기" }));
    const detail = screen.getByTestId("detail-b@example.com");
    expect(within(detail).queryByRole("heading", { name: /Smartsheet 시트/ })).not.toBeInTheDocument();
    expect(detail).toHaveTextContent("활동한 시트가 없습니다.");
    await userEvent.click(screen.getByRole("button", { name: "라마바 펼치기" }));
    const third = screen.getByTestId("detail-c@example.com");
    expect(third).toHaveTextContent("맡은 티켓이나 활동이 있는 스페이스가 없습니다.");
    expect(within(third).getByRole("list", { name: "라마바 요약" })).toHaveTextContent("티켓 완료율-");
  });

  it("keeps Hangul whole while composing 남덕 and leaves only that person [f8 끝 기준]", async () => {
    open();
    await loaded();
    const box = screen.getByRole("searchbox", { name: "이름, 이메일 검색" }) as HTMLInputElement;
    fireEvent.compositionStart(box);
    for (const text of ["ㄴ", "나", "남", "남ㄷ", "남더", "남덕"]) fireEvent.change(box, { target: { value: text } });
    expect(box.value).toBe("남덕");
    await waitFor(() => expect(nameOrder()).toEqual(["남덕가"]));
    expect(box.value).toBe("남덕");
    fireEvent.compositionEnd(box, { target: { value: "남덕" } });
    await waitFor(() => expect(nameOrder()).toEqual(["남덕가"]));
    expect(box.value).toBe("남덕");
  });

  it("finds by a part of the email", async () => {
    open();
    await loaded();
    await userEvent.type(screen.getByRole("searchbox", { name: "이름, 이메일 검색" }), "c@ex");
    await waitFor(() => expect(nameOrder()).toEqual(["라마바"]));
  });

  it("says nobody matches with the search word", async () => {
    open();
    await loaded();
    await userEvent.type(screen.getByRole("searchbox", { name: "이름, 이메일 검색" }), "없는사람");
    expect(
      await screen.findByText("「없는사람」에 맞는 사람이 없습니다. 이름이나 이메일 일부로 찾아 보세요."),
    ).toBeInTheDocument();
  });

  it("sorts by the column heads with arrows, activity high first at the start, with no sort box [f8-14]", async () => {
    const { router } = open();
    const table = await loaded();
    expect(screen.queryByRole("combobox", { name: "정렬" })).not.toBeInTheDocument();
    const sortParam = () => new URLSearchParams(router.state.location.search).get("sort");
    const headCell = (name: string) => within(table).getByRole("button", { name }).closest("th") as HTMLElement;
    const click = (name: string) => userEvent.click(within(table).getByRole("button", { name }));
    expect(headCell("활동")).toHaveAttribute("aria-sort", "descending");
    expect(headCell("활동")).toHaveTextContent("▼");
    expect(headCell("맡은 티켓")).toHaveAttribute("aria-sort", "none");
    for (const head of ["이름", "도구", "12.01 - 12.10 활동"]) {
      expect(within(table).queryByRole("button", { name: head })).not.toBeInTheDocument();
    }
    await click("맡은 티켓");
    expect(nameOrder()).toEqual(["사바아", "가나다", "남덕가", "라마바"]);
    expect(headCell("맡은 티켓")).toHaveAttribute("aria-sort", "ascending");
    expect(headCell("맡은 티켓")).toHaveTextContent("▲");
    expect(headCell("활동")).toHaveAttribute("aria-sort", "none");
    expect(sortParam()).toBe("tasks:asc");
    await click("맡은 티켓");
    expect(nameOrder()).toEqual(["남덕가", "가나다", "사바아", "라마바"]);
    expect(sortParam()).toBe("tasks:desc");
    await click("마지막 활동");
    expect(nameOrder()).toEqual(["라마바", "남덕가", "가나다", "사바아"]);
    await click("프로젝트");
    expect(nameOrder()).toEqual(["사바아", "남덕가", "라마바", "가나다"]);
    await click("단계별 수와 완료율");
    expect(nameOrder()).toEqual(["남덕가", "가나다", "라마바", "사바아"]);
    await click("기한 지남");
    expect(nameOrder()).toEqual(["남덕가", "사바아", "가나다", "라마바"]);
    await click("활동");
    expect(nameOrder()).toEqual(["사바아", "라마바", "남덕가", "가나다"]);
    await click("활동");
    expect(nameOrder()).toEqual(["가나다", "남덕가", "라마바", "사바아"]);
    expect(sortParam()).toBeNull();
  });

  it("sorts the start and end date columns", async () => {
    const dated = (days: number, tool: PeopleWorkTool) => {
      const base = body(days, tool);
      const dates: [string | null, string | null][] = [
        ["2026-11-02", "2027-01-15"],
        ["2026-10-01", "2026-12-20"],
        [null, null],
        ["2026-12-01", null],
      ];
      return { ...base, people: base.people.map((person, i) => ({ ...person, start_date: dates[i][0], end_date: dates[i][1] })) };
    };
    open(`?${PERIOD}`, dated);
    const table = await loaded();
    await userEvent.click(within(table).getByRole("button", { name: "시작일" }));
    expect(nameOrder()).toEqual(["남덕가", "가나다", "사바아", "라마바"]);
    await userEvent.click(within(table).getByRole("button", { name: "종료일" }));
    expect(nameOrder()).toEqual(["남덕가", "가나다", "라마바", "사바아"]);
    await userEvent.click(within(table).getByRole("button", { name: "종료일" }));
    expect(nameOrder()).toEqual(["가나다", "남덕가", "라마바", "사바아"]);
  });

  it("asks again with the tool and keeps it in the address", async () => {
    const { requests, router } = open();
    await loaded();
    await userEvent.click(within(screen.getByRole("group", { name: "도구" })).getByRole("button", { name: "Jira" }));
    await waitFor(() => expect(requests.at(-1)).toEqual({ start: "2026-12-01", end: "2026-12-10", tool: "jira" }));
    expect(router.state.location.search).toContain("tool=jira");
    await waitFor(() =>
      expect(screen.queryByRole("table", { name: "가나다 Smartsheet 시트" })).not.toBeInTheDocument(),
    );
    expect(screen.getByTestId("detail-a@example.com")).not.toHaveTextContent("Smartsheet");
  });

  it("draws one small bar a day up to 60 days and one a week beyond", async () => {
    open();
    await loaded();
    const first = screen.getAllByTestId("spark")[0];
    expect(first.querySelectorAll("[data-spark-bar]")).toHaveLength(10);
    expect(first).toHaveAttribute("aria-label", "날마다 활동");
  });

  it("groups the small bar by week for 61 days or more", async () => {
    open("?from=2026-10-01&to=2026-12-10");
    await loaded();
    const first = screen.getAllByTestId("spark")[0];
    expect(first.querySelectorAll("[data-spark-bar]")).toHaveLength(11);
    expect(first).toHaveAttribute("aria-label", "주마다 활동");
  });

  it("points to the 판단 기준 tab instead of a 기준 box [f8-10]", async () => {
    open();
    await loaded();
    expect(screen.queryByRole("region", { name: "기준" })).not.toBeInTheDocument();
    expect(screen.getByText(/용어 뜻은/)).toHaveTextContent("용어 뜻은 판단 기준 탭에 있습니다.");
    expect(within(screen.getByRole("main")).getByRole("link", { name: "판단 기준" })).toHaveAttribute("href", "/criteria");
    const main = screen.getByRole("main").textContent ?? "";
    expect(main).not.toContain("·");
    expect(main).not.toContain("좌석");
  });

  it("asks again when 새로고침 is pressed", async () => {
    serveDashboard();
    const { requests } = open();
    await loaded();
    const refresh = screen.getByRole("button", { name: "새로고침" });
    await waitFor(() => expect(refresh).toBeEnabled());
    const before = requests.length;
    await userEvent.click(refresh);
    await waitFor(() => expect(requests.length).toBe(before + 1));
  });

  it("shows the failure instead of an empty table", async () => {
    serveMe(workAdmin);
    server.use(http.get("*/api/usage/people-work/", () => fail(403, "people_work_disabled", "꺼져 있습니다")));
    renderApp(`/people-work?${PERIOD}`);
    expect(await screen.findByRole("alert")).toHaveTextContent("데이터를 불러오지 못했습니다. 꺼져 있습니다");
  });
});

const rowOf = (table: HTMLElement, key: string) =>
  within(table).getAllByRole("row").find((item) => item.getAttribute("data-person") === key) as HTMLElement;

describe("people work rule 11: everyone and Smartsheet activity only [f8-11]", () => {
  it("lists C with no work as 0 and -, hides C with the checkbox and keeps it in the address", async () => {
    const { router } = open();
    const table = await loaded();
    const row = rowOf(table, "d@example.com");
    expect(within(row).getByTestId("tasks")).toHaveTextContent("티켓 0건");
    expect(within(row).getByTestId("rate")).toHaveTextContent("-");
    expect(within(row).getByTestId("overdue")).toHaveTextContent("0");
    expect(within(row).getByTestId("activity")).toHaveTextContent("티켓 0, 행 0");
    expect(within(row).getByTestId("last")).toHaveTextContent("활동 없음");
    const hide = screen.getByRole("checkbox", { name: "활동인원만" });
    expect(hide).not.toBeChecked();
    await userEvent.click(hide);
    expect(hide).toBeChecked();
    expect(nameOrder()).toEqual(["가나다", "남덕가", "라마바"]);
    expect(router.state.location.search).toContain("hide=idle");
    await userEvent.click(hide);
    expect(nameOrder()).toEqual(["가나다", "남덕가", "라마바", "사바아"]);
    expect(router.state.location.search).not.toContain("hide=");
  });

  it("keeps hiding after a reload from the address and works with the search and the sort", async () => {
    open(`?${PERIOD}&hide=idle&sort=tasks:desc`);
    await loaded();
    expect(screen.getByRole("checkbox", { name: "활동인원만" })).toBeChecked();
    expect(nameOrder()).toEqual(["남덕가", "가나다", "라마바"]);
    await userEvent.type(screen.getByRole("searchbox", { name: "이름, 이메일 검색" }), "d@ex");
    expect(await screen.findByText("「d@ex」에 맞는 사람이 없습니다. 이름이나 이메일 일부로 찾아 보세요.")).toBeInTheDocument();
  });

  it("shows B who changed a row of sheet A with row activity 1, no ticket numbers and 시트 전체 완료율 33%", async () => {
    open();
    const table = await loaded();
    const row = rowOf(table, "c@example.com");
    expect(within(row).getByTestId("activity")).toHaveTextContent("티켓 0, 행 1");
    expect(within(row).getByTestId("tasks")).toHaveTextContent(/^-$/);
    expect(within(row).getByTestId("rate")).toHaveTextContent(/^-$/);
    expect(within(row).getByTestId("overdue")).toHaveTextContent(/^-$/);
    expect(within(row).queryByText("맡은 티켓 없음")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "라마바 펼치기" }));
    const sheet = within(screen.getByTestId("detail-c@example.com")).getByRole("table", { name: "라마바 Smartsheet 시트" });
    const cells = within(within(sheet).getAllByRole("row")[1]).getAllByRole("cell").map((cell) => cell.textContent);
    expect(cells).toEqual(["합성 시트 A", "33%", "1"]);
  });

  it("shows - for the Jira numbers when Smartsheet is chosen and only rows in the activity", async () => {
    open(`?${PERIOD}&tool=smartsheet`, (days) => smartsheetBody(days));
    const table = await loaded();
    for (const label of ["Jira 맡은 티켓", "Jira 완료율", "Jira 기한 지난 티켓"]) {
      expect(within(screen.getByRole("region", { name: label })).getByText("-")).toBeInTheDocument();
    }
    expect(screen.getByRole("region", { name: "전체 사람" })).toHaveTextContent("4명");
    const row = rowOf(table, "a@example.com");
    expect(within(row).getByTestId("activity")).toHaveTextContent(/^행 20$/);
    expect(within(row).getByTestId("tasks")).toHaveTextContent(/^-$/);
  });

  it("shows only tickets in the activity when Jira is chosen", async () => {
    open(`?${PERIOD}&tool=jira`);
    const table = await loaded();
    expect(within(rowOf(table, "a@example.com")).getByTestId("activity")).toHaveTextContent(/^티켓 10$/);
  });
});

const START_TIP = "Jira 의 Start date 값입니다. 비어 있으면 티켓을 만든 날로 대신합니다. 묶음 줄은 가장 이른 날입니다.";
const END_TIP = "Jira 의 기한입니다. 묶음 줄은 가장 늦은 날입니다. 기한이 없으면 - 로 보입니다.";

function datedBody(days: number, tool: PeopleWorkTool = "all"): PeopleWork {
  const base = body(days, tool);
  const [first, second, ...rest] = base.people;
  return {
    ...base,
    people: [
      {
        ...first,
        start_date: "2026-12-01",
        start_is_created: true,
        end_date: "2026-12-20",
        units: first.units.map((unit) =>
          unit.tool === "jira" ? { ...unit, start_date: "2026-12-01", start_is_created: true, end_date: "2026-12-20" } : unit,
        ),
      },
      { ...second, start_date: "2026-11-20", start_is_created: false, end_date: null },
      ...rest,
    ],
  };
}

const cellOf = (table: HTMLElement, row: HTMLElement, head: string) => {
  const index = headsOf(table).indexOf(head);
  if (index < 0) throw new Error(`no column ${head}`);
  return within(row).getAllByRole("cell")[index];
};

function onKstDay(day: string) {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(`${day}T03:00:00Z`));
  });
  afterEach(() => {
    vi.useRealTimers();
  });
}

describe("people work rule 12: start and end dates [f8-12]", () => {
  onKstDay("2026-12-24");

  it("shows space start 12.01 with the 만든 날 mark and end 12.20 for T1 12.03 and T2 made 12.01 [f8-12 끝 기준]", async () => {
    open(`?${PERIOD}`, datedBody);
    await loaded();
    const jira = within(screen.getByTestId("detail-a@example.com")).getByRole("table", { name: "가나다 Jira 스페이스" });
    const row = within(jira).getAllByRole("row")[1];
    const start = cellOf(jira, row, "시작일");
    expect(within(start).getByTestId("day")).toHaveTextContent(/^12\.01$/);
    const mark = within(start).getByRole("button", { name: "만든 날로 대신함" });
    expect(mark).toHaveAccessibleDescription(START_TIP);
    expect(within(cellOf(jira, row, "종료일")).getByTestId("day")).toHaveTextContent(/^12\.20$/);
  });

  it("shows the person row dates, no mark for a real Start date and - for none", async () => {
    open(`?${PERIOD}`, datedBody);
    const table = await loaded();
    const first = rowOf(table, "a@example.com");
    expect(within(cellOf(table, first, "시작일")).getByRole("button", { name: "만든 날로 대신함" })).toBeInTheDocument();
    const second = rowOf(table, "b@example.com");
    expect(cellOf(table, second, "시작일")).toHaveTextContent(/^11\.20$/);
    expect(within(cellOf(table, second, "시작일")).queryByRole("button")).not.toBeInTheDocument();
    expect(cellOf(table, second, "종료일")).toHaveTextContent(/^-$/);
    expect(cellOf(table, rowOf(table, "c@example.com"), "시작일")).toHaveTextContent(/^-$/);
  });

  it("explains 시작일 and 종료일 by mouse and by keyboard focus with a named ! icon", async () => {
    open();
    const table = await loaded();
    const head = within(within(table).getAllByRole("row")[0]).getAllByRole("columnheader");
    const startTip = within(head[4]).getByRole("button", { name: "시작일 안내" });
    const endTip = within(head[5]).getByRole("button", { name: "종료일 안내" });
    expect(startTip).toHaveTextContent("!");
    expect(startTip).toHaveAccessibleDescription(START_TIP);
    expect(endTip).toHaveAccessibleDescription(END_TIP);
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
    await userEvent.hover(startTip);
    expect(screen.getByRole("tooltip")).toHaveTextContent(START_TIP);
    await userEvent.unhover(startTip);
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
    endTip.focus();
    expect(await screen.findByRole("tooltip")).toHaveTextContent(END_TIP);
  });

  it("keeps start and end out of the Smartsheet sheet table [f8-12 끝 기준]", async () => {
    open(`?${PERIOD}`, datedBody);
    await loaded();
    const sheet = within(screen.getByTestId("detail-a@example.com")).getByRole("table", { name: "가나다 Smartsheet 시트" });
    expect(headsOf(sheet)).toEqual(["시트", "시트 전체 완료율", "활동"]);
    expect(sheet).not.toHaveTextContent("시작일");
    expect(sheet).not.toHaveTextContent("종료일");
  });
});

function tickets(total: number, page: number) {
  const count = Math.max(0, Math.min(50, total - (page - 1) * 50));
  return {
    total,
    page,
    page_size: 50,
    tickets: Array.from({ length: count }, (_, index) => {
      const key = `SYN-${(page - 1) * 50 + index + 1}`;
      return workTicket({ key, url: `https://jira.example.com/browse/${key}` });
    }),
  };
}

describe("people work rule 12: stage detail [f8-12]", () => {
  onKstDay("2026-12-24");

  it("asks only doing for the space when 진행 중 is pressed and links the key to Jira in a new tab [f8-12 끝 기준]", async () => {
    open();
    const requests = serveWorkTickets(() => ({
      total: 2,
      page: 1,
      page_size: 50,
      tickets: [
        workTicket({
          key: "SYN-7",
          url: "https://jira.example.com/browse/SYN-7",
          summary: "합성 티켓 칠",
          parent_key: "SYN-1",
          parent_summary: "합성 에픽",
          start_date: "2026-12-01",
          start_is_created: true,
          end_date: "2026-12-05",
          overdue: true,
          priority: "High",
          updated_at: "2026-12-08T16:30:00+00:00",
        }),
        workTicket({ key: "SYN-8", url: null, summary: "합성 티켓 팔", start_date: null, end_date: null, priority: null }),
      ],
    }));
    await loaded();
    const jira = within(screen.getByTestId("detail-a@example.com")).getByRole("table", { name: "가나다 Jira 스페이스" });
    await userEvent.click(within(jira).getByRole("button", { name: "진행 중 1" }));
    const dialog = await screen.findByRole("dialog", { name: "가나다 합성 스페이스 가 진행 중 티켓" });
    await within(dialog).findByText("합성 티켓 칠");
    expect(requests).toEqual([
      { person: "a@example.com", stage: "doing", unit: "j:1", start: "2026-12-01", end: "2026-12-10", page: "1" },
    ]);
    expect(screen.getByRole("button", { name: "가나다 접기", hidden: true })).toHaveAttribute("aria-expanded", "true");
    const list = within(dialog).getByRole("table");
    expect(headsOf(list)).toEqual([
      "키",
      "제목",
      "상위 작업",
      "시작일",
      "종료일",
      "기한 지남",
      "단계",
      "완료한 날",
      "우선순위",
      "고친 날",
    ]);
    const [, first, second] = within(list).getAllByRole("row");
    const link = within(first).getByRole("link", { name: "SYN-7" });
    expect(link).toHaveAttribute("href", "https://jira.example.com/browse/SYN-7");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    const cells = within(first).getAllByRole("cell");
    expect(cells[2]).toHaveTextContent("SYN-1 합성 에픽");
    expect(within(cells[3]).getByRole("button", { name: "만든 날로 대신함" })).toBeInTheDocument();
    expect(within(cells[3]).getByTestId("day")).toHaveTextContent("12.01");
    expect(cells[4]).toHaveTextContent("12.05");
    expect(cells[5]).toHaveTextContent("지남");
    expect(cells[6]).toHaveTextContent("진행 중");
    expect(cells[7]).toHaveTextContent(/^-$/);
    expect(cells[8]).toHaveTextContent("High");
    expect(cells[9]).toHaveTextContent("12.09");
    expect(within(second).queryByRole("link")).not.toBeInTheDocument();
    const secondCells = within(second).getAllByRole("cell");
    expect(secondCells[0]).toHaveTextContent("SYN-8");
    for (const index of [2, 3, 4, 5, 7, 8]) expect(secondCells[index]).toHaveTextContent(/^-$/);
    await userEvent.click(within(dialog).getByRole("button", { name: "닫기" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("asks the person row without a unit and shows the done day", async () => {
    open();
    const requests = serveWorkTickets(() => ({
      total: 1,
      page: 1,
      page_size: 50,
      tickets: [workTicket({ key: "SYN-3", stage: "done", done_date: "2026-12-04" })],
    }));
    const table = await loaded();
    const row = rowOf(table, "a@example.com");
    await userEvent.click(within(within(row).getByRole("group", { name: "가나다 단계별 수" })).getByRole("button", { name: "완료 3" }));
    const dialog = await screen.findByRole("dialog", { name: "가나다 완료 티켓" });
    await within(dialog).findByText("SYN-3");
    expect(requests).toEqual([
      { person: "a@example.com", stage: "done", unit: null, start: "2026-12-01", end: "2026-12-10", page: "1" },
    ]);
    const cells = within(within(within(dialog).getByRole("table")).getAllByRole("row")[1]).getAllByRole("cell");
    expect(cells[7]).toHaveTextContent("12.04");
    expect(screen.getByRole("button", { name: "가나다 접기", hidden: true })).toHaveAttribute("aria-expanded", "true");
  });

  it("cannot press a stage of 0 and has no stage buttons without Jira numbers", async () => {
    open();
    const table = await loaded();
    const second = within(rowOf(table, "b@example.com")).getByRole("group", { name: "남덕가 단계별 수" });
    expect(within(second).getByRole("button", { name: "진행 중 0" })).toBeDisabled();
    expect(within(second).getByRole("button", { name: "할 일 9" })).toBeEnabled();
    expect(within(rowOf(table, "c@example.com")).queryByRole("group", { name: /단계별 수/ })).not.toBeInTheDocument();
  });

  it("turns pages of 50", async () => {
    open();
    const requests = serveWorkTickets((asked) => tickets(120, Number(asked.page)));
    const table = await loaded();
    await userEvent.click(within(rowOf(table, "b@example.com")).getByRole("button", { name: "할 일 9" }));
    const dialog = await screen.findByRole("dialog", { name: "남덕가 할 일 티켓" });
    await within(dialog).findByText("SYN-50");
    expect(within(within(dialog).getByRole("table")).getAllByRole("row")).toHaveLength(51);
    expect(dialog).toHaveTextContent("120건 중 1 - 50");
    expect(within(dialog).getByRole("button", { name: "이전 쪽" })).toBeDisabled();
    await userEvent.click(within(dialog).getByRole("button", { name: "다음 쪽" }));
    await within(dialog).findByText("SYN-51");
    await userEvent.click(within(dialog).getByRole("button", { name: "다음 쪽" }));
    await within(dialog).findByText("SYN-120");
    expect(dialog).toHaveTextContent("120건 중 101 - 120");
    expect(within(dialog).getByRole("button", { name: "다음 쪽" })).toBeDisabled();
    expect(requests.map((asked) => asked.page)).toEqual(["1", "2", "3"]);
    expect(requests.every((asked) => asked.stage === "todo" && asked.unit === null)).toBe(true);
  });

  it("shows the failure in the list", async () => {
    open();
    server.use(
      http.get("*/api/usage/people-work/tickets/", () => fail(400, "INVALID_TICKET_QUERY", "조회 조건이 틀렸습니다")),
    );
    const table = await loaded();
    await userEvent.click(within(rowOf(table, "b@example.com")).getByRole("button", { name: "할 일 9" }));
    const dialog = await screen.findByRole("dialog", { name: "남덕가 할 일 티켓" });
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("조회 조건이 틀렸습니다");
  });
});

describe("people work rule 13: new name [f8-13]", () => {
  it("calls the page 이용자별 프로젝트 현황 and keeps the address", async () => {
    const { router } = open();
    await loaded();
    expect(screen.getByRole("heading", { level: 2, name: "이용자별 프로젝트 현황" })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/people-work");
    expect(screen.getByRole("main")).not.toHaveTextContent("사람별 업무");
  });
});

describe("people work dates of another year", () => {
  onKstDay("2026-12-24");

  it("shows MM.DD for this year and YY.MM.DD for the next and the last year in the rows and the stage detail", async () => {
    open(`?${PERIOD}`, (days, tool) => {
      const base = datedBody(days, tool);
      const [first, ...rest] = base.people;
      return {
        ...base,
        people: [
          {
            ...first,
            start_date: "2025-11-03",
            end_date: "2027-01-15",
            units: first.units.map((unit) => (unit.tool === "jira" ? { ...unit, start_date: "2025-11-03", end_date: "2027-01-15" } : unit)),
          },
          ...rest,
        ],
      };
    });
    serveWorkTickets(() => ({
      total: 1,
      page: 1,
      page_size: 50,
      tickets: [
        workTicket({
          key: "SYN-9",
          stage: "done",
          start_date: "2025-12-30",
          start_is_created: false,
          end_date: "2027-01-15",
          done_date: "2026-12-04",
          updated_at: "2026-12-31T15:30:00+00:00",
        }),
      ],
    }));
    const table = await loaded();
    const row = rowOf(table, "a@example.com");
    expect(cellOf(table, row, "시작일")).toHaveTextContent(/^25\.11\.03/);
    expect(cellOf(table, row, "종료일")).toHaveTextContent(/^27\.01\.15$/);
    const jira = within(screen.getByTestId("detail-a@example.com")).getByRole("table", { name: "가나다 Jira 스페이스" });
    const unitRow = within(jira).getAllByRole("row")[1];
    expect(within(cellOf(jira, unitRow, "시작일")).getByTestId("day")).toHaveTextContent(/^25\.11\.03$/);
    expect(cellOf(jira, unitRow, "종료일")).toHaveTextContent(/^27\.01\.15$/);
    expect(cellOf(table, rowOf(table, "b@example.com"), "시작일")).toHaveTextContent(/^11\.20$/);
    await userEvent.click(within(within(row).getByRole("group", { name: "가나다 단계별 수" })).getByRole("button", { name: "완료 3" }));
    const dialog = await screen.findByRole("dialog", { name: "가나다 완료 티켓" });
    await within(dialog).findByText("SYN-9");
    const list = within(dialog).getByRole("table");
    const ticket = within(list).getAllByRole("row")[1];
    expect(cellOf(list, ticket, "시작일")).toHaveTextContent(/^25\.12\.30$/);
    expect(cellOf(list, ticket, "종료일")).toHaveTextContent(/^27\.01\.15$/);
    expect(cellOf(list, ticket, "완료한 날")).toHaveTextContent(/^12\.04$/);
    expect(cellOf(list, ticket, "고친 날")).toHaveTextContent(/^27\.01\.01$/);
  });
});
