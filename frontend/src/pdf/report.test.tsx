import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Dashboard, Person } from "../api/dashboard";
import { buildDashboard, jiraRisk, jiraTool, serveDashboard, smartsheetTool, type Period } from "../test/fixtures/dashboard";
import { serveMe, servePeopleWork, workAdmin, workPerson } from "../test/fixtures/peopleWork";
import { renderApp } from "../test/renderApp";
import { CHART_COLORS, echarts } from "../charts/echarts";
import { palette } from "../styles/tokens";

const PAST = "from=2026-11-01&to=2026-11-10";

const persons: Person[] = [
  {
    name: "김민준",
    email: "minjun@example.test",
    j: { used: true, last: "2026-11-09", count: 9, units: [["스페이스 가", 9]] },
    s: { used: false, last: null, count: 0, units: [] },
  },
  {
    name: "Hong[ext]",
    email: "hong@example.test",
    j: null,
    s: { used: true, last: "2026-11-08", count: 4, units: [["시트 가", 4]] },
  },
];

function report(period: Period, overrides: Partial<Dashboard> = {}): Dashboard {
  const jira = jiraTool(period);
  return buildDashboard(period, {
    persons,
    tools: {
      jira: jiraTool(period, {
        reclaim: {
          ...jira.reclaim,
          reclaimed_list: [{ ...jira.reclaim.reclaimed_list[0], name: "홍길동/개발팀", email: "gildong@example.test" }],
          new_list: [{ name: "이서연", email: "seoyeon@example.test", day: period.to }],
        },
      }),
      smartsheet: smartsheetTool(period),
    },
    risk: [{ t: "일정", sh: "시트 가", as: "남궁민수", ro: "R", desc: "합성 설명", st: "진행 중", m: "2026-11-08" }],
    risk_jira: [jiraRisk(1, { assignee: "최지우" })],
    ...overrides,
  });
}

let print: ReturnType<typeof vi.fn>;

beforeEach(() => {
  print = vi.fn();
  vi.stubGlobal("print", print);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const FULL = `/print?kind=full&${PAST}`;
const SUMMARY = `/print?kind=summary&${PAST}`;
const FULL_TITLE = "Jira와 Smartsheet 사용 현황 보고서";
const SUMMARY_TITLE = "Jira와 Smartsheet 사용 현황 요약보고";

async function openReport(path = FULL, build: (period: Period) => Dashboard = (period) => report(period)) {
  const requests = serveDashboard(build);
  renderApp(path);
  const title = new URLSearchParams(path.split("?")[1]).get("kind") === "summary" ? SUMMARY_TITLE : FULL_TITLE;
  const root = await screen.findByRole("article", { name: title });
  await waitFor(() => expect(print).toHaveBeenCalledTimes(1));
  return { root, requests };
}

const sectionOf = (root: HTMLElement, name: string) => within(root).getByRole("region", { name });

async function chooseReport(name: "요약보고" | "전체") {
  const button = await screen.findByRole("button", { name: "보고서 PDF" });
  await waitFor(() => expect(button).toBeEnabled());
  await userEvent.click(button);
  const menu = screen.getByRole("dialog", { name: "보고서 PDF" });
  await userEvent.click(within(menu).getByRole("button", { name }));
}

describe("report button [f5-2차-8 f5-16]", () => {
  it("is one 보고서 PDF button with a small choice of 요약보고 and 전체", async () => {
    const open = vi.fn(() => ({}));
    vi.stubGlobal("open", open);
    serveDashboard();
    renderApp(`/activity?${PAST}`);
    const button = await screen.findByRole("button", { name: "보고서 PDF" });
    await waitFor(() => expect(button).toBeEnabled());
    expect(screen.queryByRole("button", { name: "PDF 저장" })).not.toBeInTheDocument();
    expect(screen.queryByText(/인쇄/)).not.toBeInTheDocument();
    await userEvent.click(button);
    expect(open).not.toHaveBeenCalled();
    const menu = screen.getByRole("dialog", { name: "보고서 PDF" });
    expect(within(menu).getAllByRole("button").map((item) => item.textContent)).toEqual(["요약보고", "전체"]);
  });

  it("opens the summary and the full print view in a new tab with the chosen period", async () => {
    const open = vi.fn(() => ({}));
    vi.stubGlobal("open", open);
    serveDashboard();
    renderApp(`/activity?${PAST}`);
    await chooseReport("요약보고");
    expect(open).toHaveBeenLastCalledWith("/print?kind=summary&from=2026-11-01&to=2026-11-10", "_blank");
    expect(screen.queryByRole("dialog", { name: "보고서 PDF" })).not.toBeInTheDocument();
    await chooseReport("전체");
    expect(open).toHaveBeenLastCalledWith("/print?kind=full&from=2026-11-01&to=2026-11-10", "_blank");
  });

  it("puts the default 30 days in the address too", async () => {
    const open = vi.fn(() => ({}));
    vi.stubGlobal("open", open);
    const requests = serveDashboard();
    renderApp("/");
    await chooseReport("전체");
    const { from, to } = requests[0];
    expect(open).toHaveBeenCalledWith(`/print?kind=full&from=${from}&to=${to}`, "_blank");
  });

  it("says so when the browser blocks the new tab", async () => {
    vi.stubGlobal("open", vi.fn(() => null));
    serveDashboard();
    renderApp(`/?${PAST}`);
    await chooseReport("요약보고");
    expect(screen.getByRole("alert")).toHaveTextContent("새 탭을 열지 못했습니다. 팝업 차단을 풀어 주세요");
  });
});

describe("full print view [f5-2차-8 f5-16]", () => {
  it("has the head, then the key numbers, 개요, 활용 현황, 프로젝트 현황, 이용자별 현황 and opens the print dialog once", async () => {
    const { root, requests } = await openReport();
    expect(requests).toContainEqual({ from: "2026-11-01", to: "2026-11-10" });
    expect(within(root).getByRole("heading", { level: 1 })).toHaveTextContent("Jira와 Smartsheet 사용 현황 보고서");
    const head = within(root).getByTestId("report-head");
    expect(head).toHaveTextContent("기간 2026-11-01 ~ 2026-11-10 (10일)");
    expect(head).toHaveTextContent(/만든 일시 \d{4}-\d{2}-\d{2} \d{2}:\d{2}/);
    expect(head).toHaveTextContent("만든 ID kim");
    expect(head).toHaveTextContent("데이터 기준 2026-12-17 09:20");
    expect(within(root).getAllByRole("heading", { level: 2 }).map((node) => node.textContent)).toEqual([
      "핵심 숫자",
      "1. 개요",
      "2. 활용 현황",
      "3. 프로젝트 현황",
      "4. 이용자별 현황",
    ]);
    expect(print).toHaveBeenCalledTimes(1);
  });

  it.each([FULL, SUMMARY, `/print?${PAST}`])("%s leaves out 계정 관리, 판단 기준, 로그인 기록, 수집 상태, old words and the app bar", async (path) => {
    const { root } = await openReport(path);
    for (const text of ["계정 관리", "판단 기준", "로그인 기록", "수집 상태", "새로고침", "보고서 PDF", "Jira 리스크", "진행율"]) {
      expect(root).not.toHaveTextContent(text);
    }
    expect(screen.queryByRole("navigation", { name: "화면" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "보고서 PDF" })).not.toBeInTheDocument();
  });

  it.each([FULL, SUMMARY])("%s has no 사람별 업무 or 이용자별 프로젝트 현황 even for an administrator with the switch on [f8-5]", async (path) => {
    serveMe(workAdmin);
    const requests = servePeopleWork((days) => ({
      summary: { people_total: 1, people_active: 1, task_total: 4, done_total: 2, rate: 50, overdue: 0 },
      people: [workPerson(days)],
    }));
    const { root } = await openReport(path);
    expect(root).not.toHaveTextContent("사람별 업무");
    expect(root).not.toHaveTextContent("이용자별 프로젝트 현황");
    expect(root).not.toHaveTextContent("맡은 작업");
    expect(root).not.toHaveTextContent("가나다");
    expect(requests).toEqual([]);
  });

  it("puts the summary key numbers and sentences first", async () => {
    const { root } = await openReport();
    const front = sectionOf(root, "핵심 숫자");
    expect(front.compareDocumentPosition(sectionOf(root, "1. 개요")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(front).getAllByRole("term").map((term) => term.textContent)).toEqual([
      "전체 계정 사용률",
      "미사용 계정",
      "미사용자(조회 기간)",
      "활동 건수",
      "회수",
    ]);
    expect(front).toHaveTextContent("계정 22 중 이용자 14명(63.6%)이 썼습니다.");
    expect(front).toHaveTextContent("Jira 주의 티켓은 1건");
  });

  it("starts every section with a summary sentence carrying the server numbers", async () => {
    const { root } = await openReport();
    expect(sectionOf(root, "1. 개요")).toHaveTextContent(
      "계정 22 중 이용자 14명(63.6%)이 썼습니다. 회수 2, 신규 2, 남은 대상 8입니다.",
    );
    expect(sectionOf(root, "2. 활용 현황")).toHaveTextContent(
      "Jira 티켓 40건, Smartsheet 행 60건이 활동했습니다. 활동 없는 단위는 Jira 스페이스 1개, Smartsheet 시트 1개이고 Jira 주의 티켓은 1건, Smartsheet 리스크 표시 작업은 1건입니다.",
    );
    expect(sectionOf(root, "3. 프로젝트 현황")).toHaveTextContent(
      "Jira 스페이스 6개 중 4개, Smartsheet 시트 9개 중 5개가 조회 기간에 활동했습니다.",
    );
    expect(sectionOf(root, "4. 이용자별 현황")).toHaveTextContent(
      "이용자 2명입니다. 미사용 계정은 Jira 4, Smartsheet 4입니다. 이름은 가렸습니다.",
    );
  });

  it("draws the overview cards, the activity tables, all project rows and a plain people table", async () => {
    const { root } = await openReport();
    const overview = sectionOf(root, "1. 개요");
    for (const card of ["두 도구 교차", "일별 활동", "활동 집중도", "미사용 기간 분포", "계정 회수 상세"]) {
      expect(overview).toHaveTextContent(card);
    }
    const activity = sectionOf(root, "2. 활용 현황");
    for (const table of [
      "Jira 상위 스페이스",
      "Smartsheet 상위 시트",
      "Jira 활동 없는 스페이스",
      "Smartsheet 활동 없는 시트",
      "Jira 주의 티켓",
      "Smartsheet 리스크 표시 작업",
    ]) {
      expect(within(activity).getByRole("table", { name: table })).toBeInTheDocument();
    }
    const jiraRisk = within(activity).getByRole("table", { name: "Jira 주의 티켓" });
    expect(within(jiraRisk).getAllByRole("row").map((row) => row.textContent)).toEqual([
      "티켓프로젝트담당기한지난 일수우선순위",
      "ABC-1 합성 리스크 1스페이스 가최○우2026-12-055일High",
    ]);
    const projects = sectionOf(root, "3. 프로젝트 현황");
    const [jiraTable, sheetTable] = within(projects).getAllByRole("table");
    const [jiraRows, sheetRows] = [jiraTable, sheetTable].map((table) => within(table).getAllByRole("row").slice(1));
    expect(jiraRows.map((row) => (row as HTMLTableRowElement).cells[0].textContent)).toEqual(["스페이스 가", "스페이스 나", "스페이스 다"]);
    expect(sheetRows.map((row) => (row as HTMLTableRowElement).cells[0].textContent)).toEqual(["시트 가", "시트 나"]);
    expect(within(jiraTable).getAllByRole("columnheader").map((cell) => cell.textContent)).toEqual([
      "스페이스",
      "오너",
      "참여자",
      "활동 건수",
      "완료율",
      "최근 활동",
    ]);
    expect(jiraRows[0]).toHaveTextContent("사○○");
    expect(jiraRows[0]).toHaveTextContent("63%");
    expect(sheetRows[0]).toHaveTextContent("사○○");
    const people = within(sectionOf(root, "4. 이용자별 현황")).getByRole("table", { name: "이용자별 현황" });
    const heads = within(people).getAllByRole("columnheader").map((cell) => cell.textContent);
    expect(heads.slice(-7)).toEqual(["이름", "상태", "최근 활동", "활동 티켓", "상태", "최근 활동", "활동 행"]);
    expect(people).not.toHaveTextContent("◀ Jira");
    expect(within(people).queryAllByRole("button")).toEqual([]);
  });

  it("cuts the top units and the risk table at 10 with 외 n건", async () => {
    const { root } = await openReport(FULL, (period) =>
      report(period, {
        tools: {
          jira: jiraTool(period, {
            top: Array.from({ length: 12 }, (_, index) => ({ id: `j:${index}`, name: `스페이스 ${index + 1}`, value: 50 - index })),
          }),
          smartsheet: smartsheetTool(period),
        },
        risk: Array.from({ length: 13 }, (_, index) => ({ t: `작업 ${index + 1}`, sh: "시트 가", as: "", ro: "R", desc: "", st: "", m: null })),
      }),
    );
    const activity = sectionOf(root, "2. 활용 현황");
    const top = within(activity).getByRole("table", { name: "Jira 상위 스페이스" });
    expect(within(top).getAllByRole("row")).toHaveLength(11);
    const risk = within(activity).getByRole("table", { name: "Smartsheet 리스크 표시 작업" });
    expect(within(risk).getAllByRole("row")).toHaveLength(11);
    expect(activity).toHaveTextContent("외 3건");
  });

  it("shows the failure of a missing tool and keeps the other sections", async () => {
    const { root } = await openReport(FULL, (period) =>
      report(period, {
        tools: { jira: null, smartsheet: smartsheetTool(period) },
        J: { at: null, error: "Jira 인증 실패", stale: null, last_run: null, fill_error: null },
      }),
    );
    expect(sectionOf(root, "3. 프로젝트 현황")).toHaveTextContent("Jira 인증 실패");
    expect(sectionOf(root, "3. 프로젝트 현황")).toHaveTextContent("시트 가");
    expect(sectionOf(root, "1. 개요")).toHaveTextContent("계정 10 중 이용자 6명(60%)이 썼습니다.");
    expect(within(root).getByTestId("report-head")).toHaveTextContent("데이터 기준 2026-12-17 09:20");
  });

  it("takes the earlier of the two last successful collections as the data time", async () => {
    const { root } = await openReport(FULL, (period) =>
      report(period, { S: { at: Date.UTC(2026, 11, 16, 18, 5), error: null, stale: null, last_run: null, fill_error: null } }),
    );
    expect(within(root).getByTestId("report-head")).toHaveTextContent("데이터 기준 2026-12-17 03:05");
  });

  it("prints in the light palette with a white page and black text even in the dark theme", async () => {
    localStorage.setItem("ix-theme", "dark");
    document.documentElement.setAttribute("data-theme", "dark");
    const { root } = await openReport();
    expect(root.getAttribute("data-theme")).toBe("light");
    expect(root.style.getPropertyValue("--color-page")).toBe("#FFFFFF");
    expect(root.style.getPropertyValue("--color-surface")).toBe("#FFFFFF");
    expect(root.style.getPropertyValue("--color-ink")).toBe("#000000");
    expect(root.style.getPropertyValue("--color-jira")).toBe(palette.light.jira);
  });

  it("sets A4 portrait, 16mm margins, 내부용 and page numbers for print", async () => {
    await openReport();
    const css = [...document.querySelectorAll("style")].map((node) => node.textContent ?? "").join("\n");
    expect(css).toContain("size: A4 portrait");
    expect(css).toContain("margin: 16mm");
    expect(css).toContain('"내부용"');
    expect(css).toContain("counter(page)");
  });
});

describe("summary print view [f5-16]", () => {
  const withIdle = (period: Period) =>
    report(period, {
      persons: [
        ...persons,
        { name: "박서준", email: "seojun@example.test", j: { used: false, last: null, count: 0, units: [] }, s: null },
      ],
    });

  const termPairs = (element: HTMLElement) => {
    const definitions = within(element).getAllByRole("definition");
    return within(element)
      .getAllByRole("term")
      .map((term, index) => [term.textContent, definitions[index].textContent]);
  };

  it("has the head without 만든 ID, then the key numbers, top projects and risk counts", async () => {
    const { root } = await openReport(SUMMARY, withIdle);
    expect(within(root).getByRole("heading", { level: 1 })).toHaveTextContent(SUMMARY_TITLE);
    const head = within(root).getByTestId("report-head");
    expect(head).toHaveTextContent("기간 2026-11-01 ~ 2026-11-10 (10일)");
    expect(head).toHaveTextContent(/만든 일시 \d{4}-\d{2}-\d{2} \d{2}:\d{2}/);
    expect(head).toHaveTextContent("데이터 기준 2026-12-17 09:20");
    expect(head).not.toHaveTextContent("만든 ID");
    expect(within(root).getAllByRole("heading", { level: 2 }).map((node) => node.textContent)).toEqual([
      "핵심 숫자",
      "월별 계정 수",
      "활동 상위 프로젝트",
      "리스크 건수",
    ]);
    expect(print).toHaveBeenCalledTimes(1);
  });

  it("shows the five key numbers and the overview and activity sentences", async () => {
    const { root } = await openReport(SUMMARY, withIdle);
    const front = sectionOf(root, "핵심 숫자");
    expect(termPairs(front)).toEqual([
      ["전체 계정 사용률", "64%"],
      ["미사용 계정", "8"],
      ["미사용자(조회 기간)", "1명"],
      ["활동 건수", "100"],
      ["회수", "2"],
    ]);
    expect([...front.querySelectorAll("p")].map((line) => line.textContent)).toEqual([
      "계정 22 중 이용자 14명(63.6%)이 썼습니다.",
      "회수 2, 신규 2, 남은 대상 8입니다.",
      "Jira 티켓 40건, Smartsheet 행 60건이 활동했습니다.",
      "활동 없는 단위는 Jira 스페이스 1개, Smartsheet 시트 1개이고 Jira 주의 티켓은 1건, Smartsheet 리스크 표시 작업은 1건입니다.",
    ]);
  });

  it("draws one stacked monthly account chart from seat_months with gaps for missing months [f5-16 f4-36]", async () => {
    const months = (values: (number | null)[]) =>
      values.map((value, index) => ({ month: `2026-${String(index + 5).padStart(2, "0")}`, value }));
    const { root } = await openReport(SUMMARY, (period) =>
      report(period, {
        tools: {
          jira: jiraTool(period, { seat_months: months([10, 11, null, 12, 12, 13]) }),
          smartsheet: smartsheetTool(period, { seat_months: months([5, 5, null, 6, 7, 7]) }),
        },
      }),
    );
    const section = sectionOf(root, "월별 계정 수");
    const charts = within(section).getAllByRole("img");
    expect(charts).toHaveLength(1);
    expect(charts[0]).toHaveAccessibleName("월별 계정 수 그림");
    const chart = echarts.getInstanceByDom(charts[0]);
    if (!chart) throw new Error("chart missing");
    const option = chart.getOption() as {
      xAxis: { data: string[] }[];
      series: { type: string; name: string; stack: string; data: (number | null)[]; itemStyle: { color: string } }[];
    };
    expect(option.xAxis[0].data).toEqual(["5월", "6월", "7월", "8월", "9월", "10월"]);
    expect(option.series.map((series) => [series.type, series.name, series.stack])).toEqual([
      ["bar", "Jira", "accounts"],
      ["bar", "Smartsheet", "accounts"],
    ]);
    expect(option.series[0].data).toEqual([10, 11, null, 12, 12, 13]);
    expect(option.series[1].data).toEqual([5, 5, null, 6, 7, 7]);
    expect(option.series.map((series) => series.itemStyle.color)).toEqual([CHART_COLORS.light.jira, CHART_COLORS.light.ss]);
  });

  it("draws the chart with the tool that answered and says 해당 데이터 없음 without months", async () => {
    const { root } = await openReport(SUMMARY, (period) =>
      report(period, {
        tools: { jira: null, smartsheet: smartsheetTool(period, { seat_months: [{ month: "2026-12", value: 7 }] }) },
        J: { at: null, error: "Jira 인증 실패", stale: null, last_run: null, fill_error: null },
      }),
    );
    const element = within(sectionOf(root, "월별 계정 수")).getByRole("img", { name: "월별 계정 수 그림" });
    const option = echarts.getInstanceByDom(element)?.getOption() as { series: { name: string }[] };
    expect(option.series.map((series) => series.name)).toEqual(["Smartsheet"]);
    cleanup();
    const empty = await openReport(SUMMARY);
    expect(sectionOf(empty.root, "월별 계정 수")).toHaveTextContent("해당 데이터 없음");
    expect(within(sectionOf(empty.root, "월별 계정 수")).queryByRole("img")).not.toBeInTheDocument();
  });

  it("lists the top 5 projects of each tool with name and count only", async () => {
    const { root } = await openReport(SUMMARY, (period) =>
      report(period, {
        tools: {
          jira: jiraTool(period, {
            top: Array.from({ length: 7 }, (_, index) => ({ id: `j:${index}`, name: `스페이스 ${index + 1}`, value: 50 - index })),
          }),
          smartsheet: smartsheetTool(period),
        },
      }),
    );
    const top = sectionOf(root, "활동 상위 프로젝트");
    const jira = within(top).getByRole("table", { name: "Jira 상위 스페이스" });
    expect(within(jira).getAllByRole("row").map((row) => row.textContent)).toEqual([
      "순위스페이스활동 건수",
      "1스페이스 150",
      "2스페이스 249",
      "3스페이스 348",
      "4스페이스 447",
      "5스페이스 546",
    ]);
    expect(top).not.toHaveTextContent("외 2건");
    const sheet = within(top).getByRole("table", { name: "Smartsheet 상위 시트" });
    expect(within(sheet).getAllByRole("row")).toHaveLength(2);
  });

  it("gives the risk counts as numbers only", async () => {
    const { root } = await openReport(SUMMARY);
    const risk = sectionOf(root, "리스크 건수");
    expect(termPairs(risk)).toEqual([
      ["Jira 주의 티켓", "1건"],
      ["기한 지난 미완료", "803건"],
      ["Smartsheet 리스크 표시 작업", "1건"],
    ]);
    expect(within(risk).queryAllByRole("table")).toEqual([]);
  });

  it("has no person name or email, masked or not, and no person table", async () => {
    const { root } = await openReport(SUMMARY, withIdle);
    const text = root.textContent ?? "";
    const names = ["김민준", "김○준", "Hong", "HO***g", "홍길동", "홍○동", "이서연", "이○연", "남궁민수", "남○○수", "최지우", "최○우", "박서준", "박○준"];
    for (const name of names) expect(text).not.toContain(name);
    expect(text).not.toContain("example.test");
    expect(within(root).queryByRole("table", { name: "이용자별 현황" })).not.toBeInTheDocument();
    expect(within(root).getAllByRole("table")).toHaveLength(2);
  });

  it("shows the failure when both tools failed", async () => {
    const failed = { at: null, error: "인증 실패", stale: null, last_run: null, fill_error: null };
    const { root } = await openReport(SUMMARY, (period) =>
      report(period, { tools: { jira: null, smartsheet: null }, J: failed, S: failed }),
    );
    expect(sectionOf(root, "핵심 숫자")).toHaveTextContent("두 도구 모두 조회 실패");
  });
});

describe("report name mask [f5-2차-9 f4-32]", () => {
  it("shows names as 김○수 everywhere and never the real name or the email", async () => {
    const { root } = await openReport();
    const text = root.textContent ?? "";
    for (const masked of ["김○준", "HO***g[ext]", "홍○동/개발팀", "이○연", "남○○수", "최○우"]) expect(text).toContain(masked);
    for (const real of ["김민준", "Hong[ext]", "홍길동", "이서연", "남궁민수", "최지우", "사용자 0"]) expect(text).not.toContain(real);
    expect(text).not.toContain("example.test");
    for (const id of ["minjun", "hong@", "gildong", "seoyeon"]) expect(text).not.toContain(id);
  });

  it("keeps real names on the normal web screens", async () => {
    serveDashboard((period) => report(period));
    renderApp(`/people?${PAST}`);
    expect(await screen.findByText("김민준")).toBeInTheDocument();
  });
});
