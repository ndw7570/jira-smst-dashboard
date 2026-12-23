import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http } from "msw";
import { describe, expect, it } from "vitest";
import type { PeopleWork, PeopleWorkTool, WorkPerson } from "../api/peopleWork";
import { addDays, todayKst } from "../period/period";
import { serveDashboard } from "../test/fixtures/dashboard";
import { serveMe, servePeopleWork, workAdmin, workPerson, workUnit } from "../test/fixtures/peopleWork";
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
      active_days: 4,
      last_activity_day: today,
      units: [
        workUnit({ id: "j:1", name: "합성 스페이스 가", activity: 10, overdue: 2 }),
        workUnit({ tool: "smartsheet", id: "s:9007199254740001", name: "합성 시트 가", task_total: 2, todo: 0, doing: 1, done: 1, rate: 50, overdue: null, activity: 20 }),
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
      active_days: 2,
      last_activity_day: addDays(today, -3),
      units: [workUnit({ id: "j:2", name: "합성 스페이스 나", task_total: 9, todo: 9, doing: 0, done: 0, rate: 0, activity: 12 })],
    }),
    workPerson(days, {
      key: "c@example.com",
      name: "라마바",
      email: "c@example.com",
      tools: ["smartsheet"],
      unit_count: 0,
      task_total: 0,
      todo: 0,
      doing: 0,
      done: 0,
      rate: null,
      overdue: null,
      activity: 3,
      active_days: 1,
      last_activity_day: addDays(today, -40),
      units: [],
    }),
  ];
}

function body(days: number, tool: PeopleWorkTool = "all"): PeopleWork {
  const list = people(days).map((person) => ({
    ...person,
    units: person.units.filter((unit) => tool === "all" || unit.tool === tool),
  }));
  return {
    summary: { people_active: 3, task_total: 15, done_total: 3, rate: 20, overdue: 2 },
    people: list,
    ss_sheets_without_assignee: 4,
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

async function loaded() {
  return screen.findByRole("table", { name: "사람별 업무" });
}

describe("people work tab visibility [f8-1 f8-5 f8-8]", () => {
  it("puts 사람별 업무 right after 이용자별 현황 for an administrator with the switch on", async () => {
    serveMe(workAdmin);
    renderApp("/");
    const tabs = await screen.findByRole("navigation", { name: "화면" });
    await within(tabs).findByRole("link", { name: "사람별 업무" });
    expect(within(tabs).getAllByRole("link").map((link) => [link.textContent, link.getAttribute("href")])).toEqual([
      ["개요", "/"],
      ["활용 현황", "/activity"],
      ["프로젝트 현황", "/projects"],
      ["이용자별 현황", "/people"],
      ["사람별 업무", "/people-work"],
      ["계정 관리", "/accounts"],
      ["판단 기준", "/criteria"],
    ]);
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
    expect(within(tabs).queryByRole("link", { name: "사람별 업무" })).not.toBeInTheDocument();
    expect(requests).toEqual([]);
  });
});

describe("people work page [f8-5 f8-8]", () => {
  it("asks the API with start, end and tool, and shows the four numbers with their lines", async () => {
    const { requests } = open();
    await loaded();
    expect(requests[0]).toEqual({ start: "2026-12-01", end: "2026-12-10", tool: "all" });
    const expected: [string, string, string][] = [
      ["일한 사람", "3명", "12.01 - 12.10에 활동이 1건 이상"],
      ["맡은 작업", "15건", "담당자가 정해진 Jira 티켓과 Smartsheet 행"],
      ["전체 완료율", "20%", "완료 ÷ 맡은 작업"],
      ["기한 지난 작업", "2건", "미완료이고 기한이 오늘 전"],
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
    expect(screen.getByRole("region", { name: "기준" })).toHaveTextContent("활동: 최근 30일에 만들거나 고친 티켓과 행 수(같은 것을 여러 번 고쳐도 1건). 실제로 일한 시간이 아닙니다.");
  });

  it("has the table columns of the mockup and the stage legend", async () => {
    open();
    const table = await loaded();
    const heads = within(within(table).getAllByRole("row")[0]).getAllByRole("columnheader").map((cell) => cell.textContent);
    expect(heads).toEqual([
      "이름",
      "도구",
      "프로젝트",
      "맡은 작업",
      "진행 단계와 완료율",
      "기한 지남",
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
    expect(nameOrder()).toEqual(["가나다", "남덕가", "라마바"]);
    expect(personRows().map((button) => button.getAttribute("aria-expanded"))).toEqual(["true", "false", "false"]);
    expect(screen.getByRole("table", { name: "가나다 Jira 스페이스" })).toBeInTheDocument();
    expect(screen.getByRole("table", { name: "가나다 Smartsheet 시트" })).toBeInTheDocument();
  });

  it("shows the person cells: tags, rate, overdue, 오늘 and n일 전, and - for no rate", async () => {
    open();
    const table = await loaded();
    const rows = within(table).getAllByRole("row").filter((row) => row.getAttribute("data-person") !== null);
    const [first, second, third] = rows;
    expect(within(first).getByText("가나다")).toBeInTheDocument();
    expect(within(first).getByText("a@example.com")).toBeInTheDocument();
    expect(within(first).getByText("Jira")).toBeInTheDocument();
    expect(within(first).getByText("Smartsheet")).toBeInTheDocument();
    expect(within(first).getByTestId("overdue")).toHaveTextContent("2");
    expect(within(first).getByTestId("rate")).toHaveTextContent("50%");
    expect(within(first).getByTestId("last")).toHaveTextContent("오늘");
    expect(within(second).getByTestId("last")).toHaveTextContent("3일 전");
    expect(within(second).getByTestId("overdue")).toHaveTextContent("0");
    expect(within(second).getByTestId("overdue")).toHaveClass("text-ink-faint");
    expect(within(third).getByTestId("rate")).toHaveTextContent("-");
    expect(within(third).getByTestId("overdue")).toHaveTextContent("-");
    expect(within(third).getByText("맡은 작업 없음")).toBeInTheDocument();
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
    expect(side).toHaveTextContent("완료율50%");
    expect(within(detail).getByRole("heading", { name: "Jira 스페이스 1개" })).toBeInTheDocument();
    expect(within(detail).getByRole("heading", { name: "Smartsheet 시트 1개" })).toBeInTheDocument();
    const jira = within(detail).getByRole("table", { name: "가나다 Jira 스페이스" });
    expect(within(jira).getAllByRole("columnheader").map((cell) => cell.textContent)).toEqual([
      "스페이스",
      "맡은 작업",
      "진행 단계와 완료율",
      "단계별 수",
      "기한 지남",
      "활동",
    ]);
    const jiraCells = within(within(jira).getAllByRole("row")[1]).getAllByRole("cell").map((cell) => cell.textContent);
    expect(jiraCells[0]).toBe("합성 스페이스 가");
    expect(jiraCells[3]).toBe("완료 2, 진행 중 1, 할 일 1");
    const sheet = within(detail).getByRole("table", { name: "가나다 Smartsheet 시트" });
    expect(within(sheet).getAllByRole("columnheader")[0]).toHaveTextContent("시트");
    const sheetCells = within(within(sheet).getAllByRole("row")[1]).getAllByRole("cell").map((cell) => cell.textContent);
    expect(sheetCells[4]).toBe("-");
  });

  it("gives one line instead of a group for a tool with no units", async () => {
    open();
    await loaded();
    await userEvent.click(screen.getByRole("button", { name: "남덕가 펼치기" }));
    const detail = screen.getByTestId("detail-b@example.com");
    expect(within(detail).queryByRole("heading", { name: /Smartsheet 시트/ })).not.toBeInTheDocument();
    expect(detail).toHaveTextContent("Smartsheet 는 맡은 행이 없어 나오지 않습니다.");
    await userEvent.click(screen.getByRole("button", { name: "라마바 펼치기" }));
    const third = screen.getByTestId("detail-c@example.com");
    expect(third).toHaveTextContent("맡은 티켓이나 활동이 있는 스페이스가 없습니다.");
    expect(within(third).getByRole("list", { name: "라마바 요약" })).toHaveTextContent("완료율-");
  });

  it("keeps Hangul whole while composing 남덕 and leaves only that person [f8 끝 기준]", async () => {
    open();
    await loaded();
    const box = screen.getByRole("searchbox", { name: "이름, 이메일 검색" }) as HTMLInputElement;
    fireEvent.compositionStart(box);
    for (const text of ["ㄴ", "나", "남", "남ㄷ", "남더", "남덕"]) fireEvent.change(box, { target: { value: text } });
    expect(box.value).toBe("남덕");
    expect(nameOrder()).toEqual(["가나다", "남덕가", "라마바"]);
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

  it("sorts by the four choices and keeps the choice in the address", async () => {
    const { router } = open();
    await loaded();
    const select = screen.getByRole("combobox", { name: "정렬" });
    expect(within(select).getAllByRole("option").map((option) => option.textContent)).toEqual([
      "활동 많은 순",
      "맡은 작업 많은 순",
      "완료율 높은 순",
      "기한 지난 작업 많은 순",
    ]);
    await userEvent.selectOptions(select, "맡은 작업 많은 순");
    expect(nameOrder()).toEqual(["남덕가", "가나다", "라마바"]);
    expect(router.state.location.search).toContain("sort=tasks");
    await userEvent.selectOptions(select, "완료율 높은 순");
    expect(nameOrder()).toEqual(["가나다", "남덕가", "라마바"]);
    await userEvent.selectOptions(select, "기한 지난 작업 많은 순");
    expect(nameOrder()).toEqual(["가나다", "남덕가", "라마바"]);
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

  it("puts the 기준 box under the table with the chosen period", async () => {
    open();
    await loaded();
    const basis = screen.getByRole("region", { name: "기준" });
    expect(basis).toHaveTextContent("맡은 작업: 담당자가 이 사람인 Jira 티켓(하위 작업 제외)과 Smartsheet 행.");
    expect(basis).toHaveTextContent("활동: 12.01 - 12.10에 만들거나 고친 티켓과 행 수(같은 것을 여러 번 고쳐도 1건). 실제로 일한 시간이 아닙니다.");
    expect(basis).toHaveTextContent("프로젝트: 맡은 작업이 있거나 12.01 - 12.10에 활동한 Jira 스페이스와 Smartsheet 시트.");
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
