import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Dashboard, Person } from "../api/dashboard";
import { buildDashboard, jiraRisk, jiraTool, serveDashboard, smartsheetTool, type Period } from "../test/fixtures/dashboard";
import { renderApp } from "../test/renderApp";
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

async function openReport(path = `/print?${PAST}`, build: (period: Period) => Dashboard = (period) => report(period)) {
  const requests = serveDashboard(build);
  renderApp(path);
  const root = await screen.findByRole("article", { name: "Jira와 Smartsheet 사용 현황 보고서" });
  await waitFor(() => expect(print).toHaveBeenCalledTimes(1));
  return { root, requests };
}

const sectionOf = (root: HTMLElement, name: string) => within(root).getByRole("region", { name });

describe("report button [f5-2차-8]", () => {
  it("is one 보고서 PDF button that opens the print view in a new tab with the chosen period", async () => {
    const open = vi.fn(() => ({}));
    vi.stubGlobal("open", open);
    serveDashboard();
    renderApp(`/activity?${PAST}`);
    const button = await screen.findByRole("button", { name: "보고서 PDF" });
    await waitFor(() => expect(button).toBeEnabled());
    expect(screen.queryByRole("button", { name: "PDF 저장" })).not.toBeInTheDocument();
    expect(screen.queryByText(/인쇄/)).not.toBeInTheDocument();
    await userEvent.click(button);
    expect(open).toHaveBeenCalledWith("/print?from=2026-11-01&to=2026-11-10", "_blank");
  });

  it("puts the default 30 days in the address too", async () => {
    const open = vi.fn(() => ({}));
    vi.stubGlobal("open", open);
    const requests = serveDashboard();
    renderApp("/");
    const button = await screen.findByRole("button", { name: "보고서 PDF" });
    await waitFor(() => expect(button).toBeEnabled());
    await userEvent.click(button);
    const { from, to } = requests[0];
    expect(open).toHaveBeenCalledWith(`/print?from=${from}&to=${to}`, "_blank");
  });

  it("says so when the browser blocks the new tab", async () => {
    vi.stubGlobal("open", vi.fn(() => null));
    serveDashboard();
    renderApp(`/?${PAST}`);
    const button = await screen.findByRole("button", { name: "보고서 PDF" });
    await waitFor(() => expect(button).toBeEnabled());
    await userEvent.click(button);
    expect(screen.getByRole("alert")).toHaveTextContent("새 탭을 열지 못했습니다. 팝업 차단을 풀어 주세요");
  });
});

describe("print view [f5-2차-8]", () => {
  it("has the head, then 개요, 활용 현황, 프로젝트 현황, 이용자별 현황 and opens the print dialog once", async () => {
    const { root, requests } = await openReport();
    expect(requests).toContainEqual({ from: "2026-11-01", to: "2026-11-10" });
    expect(within(root).getByRole("heading", { level: 1 })).toHaveTextContent("Jira와 Smartsheet 사용 현황 보고서");
    const head = within(root).getByTestId("report-head");
    expect(head).toHaveTextContent("기간 2026-11-01 ~ 2026-11-10 (10일)");
    expect(head).toHaveTextContent(/만든 일시 \d{4}-\d{2}-\d{2} \d{2}:\d{2}/);
    expect(head).toHaveTextContent("만든 ID kim");
    expect(head).toHaveTextContent("데이터 기준 2026-12-17 09:20");
    expect(within(root).getAllByRole("heading", { level: 2 }).map((node) => node.textContent)).toEqual([
      "1. 개요",
      "2. 활용 현황",
      "3. 프로젝트 현황",
      "4. 이용자별 현황",
    ]);
    expect(print).toHaveBeenCalledTimes(1);
  });

  it("leaves out 계정 관리, 판단 기준, 로그인 기록, 수집 상태 and the app bar", async () => {
    const { root } = await openReport();
    for (const text of ["계정 관리", "판단 기준", "로그인 기록", "수집 상태", "새로고침", "보고서 PDF"]) {
      expect(root).not.toHaveTextContent(text);
    }
    expect(screen.queryByRole("navigation", { name: "화면" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "보고서 PDF" })).not.toBeInTheDocument();
  });

  it("starts every section with a summary sentence carrying the server numbers", async () => {
    const { root } = await openReport();
    expect(sectionOf(root, "1. 개요")).toHaveTextContent(
      "계정 22 중 이용자 14명(63.6%)이 썼습니다. 회수 2, 신규 2, 남은 대상 8입니다.",
    );
    expect(sectionOf(root, "2. 활용 현황")).toHaveTextContent(
      "Jira 티켓 40건, Smartsheet 행 60건이 활동했습니다. 활동 없는 단위는 Jira 스페이스 1개, Smartsheet 시트 1개이고 Jira 리스크 티켓은 1건, Smartsheet 리스크 표시 작업은 1건입니다.",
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
      "Jira 리스크 티켓",
      "Smartsheet 리스크 표시 작업",
    ]) {
      expect(within(activity).getByRole("table", { name: table })).toBeInTheDocument();
    }
    const jiraRisk = within(activity).getByRole("table", { name: "Jira 리스크 티켓" });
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
      "진행율",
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
    const { root } = await openReport(`/print?${PAST}`, (period) =>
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
    const { root } = await openReport(`/print?${PAST}`, (period) =>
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
    const { root } = await openReport(`/print?${PAST}`, (period) =>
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
