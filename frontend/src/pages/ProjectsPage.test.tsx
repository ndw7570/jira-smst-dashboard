import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { buildDashboard, jiraTool, serveDashboard, smartsheetTool } from "../test/fixtures/dashboard";
import { serveUnit } from "../test/fixtures/unit";
import { renderApp } from "../test/renderApp";

const PERIOD = "from=2026-12-01&to=2026-12-10";

function open(search = "") {
  serveDashboard();
  return renderApp(`/projects?${PERIOD}${search}`);
}

async function table() {
  return screen.findByRole("table", { name: "프로젝트 현황" });
}

async function bodyRows() {
  return within(await table())
    .getAllByRole("row")
    .slice(1);
}

async function rowTexts() {
  return (await bodyRows()).map((row) =>
    within(row)
      .getAllByRole("cell")
      .map((cell) => cell.textContent)
      .filter((text) => text !== "›"),
  );
}

const firstCells = async () => (await rowTexts()).map((row) => row[0]);

const headers = async () =>
  within(await table())
    .getAllByRole("columnheader")
    .map((header) => header.textContent)
    .filter((text) => text !== "");

const toolGroup = () => screen.getByRole("group", { name: "도구" });

describe("projects tab #22", () => {
  it("sits between 활용 현황 and 이용자별 현황 [f5 v0.0.5-1차-3]", async () => {
    open();
    const tabs = await screen.findByRole("navigation", { name: "화면" });
    expect(within(tabs).getAllByRole("link").map((link) => link.textContent)).toEqual([
      "개요",
      "활용 현황",
      "프로젝트 현황",
      "이용자별 현황",
      "판단 기준",
    ]);
    expect(within(tabs).getByRole("link", { name: "프로젝트 현황" })).toHaveAttribute("aria-current", "page");
    expect(await screen.findByRole("heading", { name: "프로젝트 현황" })).toBeInTheDocument();
  });

  it("Jira by default: tree spaces plus quiet spaces, 활동 건수 desc, quiet with 0 and 기록 없음 [A4-14 A5-22]", async () => {
    open();
    expect(await headers()).toEqual(["스페이스", "오너", "참여자", "활동 건수", "완료율", "최근 활동"]);
    expect(within(toolGroup()).getAllByRole("button").map((button) => button.textContent)).toEqual([
      "Jira",
      "Smartsheet",
    ]);
    expect(within(toolGroup()).getByRole("button", { name: "Jira" })).toHaveAttribute("aria-pressed", "true");
    expect(await rowTexts()).toEqual([
      ["스페이스 가", "사용자 01", "4명", "25", "63%", "오늘"],
      ["스페이스 나", "사용자 02", "2명", "15", "25%", "9일 전"],
      ["스페이스 다", "-", "0명", "0", "-", "기록 없음"],
    ]);
    const filters = screen.getByRole("group", { name: "활동 필터" });
    expect(within(filters).getAllByRole("button").map((button) => button.textContent)).toEqual([
      "전체 3",
      "활동 2",
      "활동 없음 1",
    ]);
  });

  it("활동 없음 shows only the quiet units and writes f [A4-14]", async () => {
    const router = open();
    await table();
    await userEvent.click(screen.getByRole("button", { name: "활동 없음 1" }));
    expect(router.state.location.search).toContain("f=quiet");
    expect(await firstCells()).toEqual(["스페이스 다"]);
  });

  it("Smartsheet: sheets with their workspace, tool=s, filter and search kept", async () => {
    const router = open(`&f=active&q=${encodeURIComponent("시트")}`);
    await table();
    await userEvent.click(within(toolGroup()).getByRole("button", { name: "Smartsheet" }));
    const search = router.state.location.search;
    expect(search).toContain("tool=s");
    expect(search).toContain("f=active");
    expect(screen.getByRole("searchbox", { name: "이름 검색" })).toHaveValue("시트");
    expect(await headers()).toEqual(["시트", "워크스페이스", "오너", "참여자", "활동 건수", "완료율", "최근 활동"]);
    expect(await rowTexts()).toEqual([["시트 가", "워크스페이스 가", "사용자 04", "5명", "60", "-", "1일 전"]]);
    await userEvent.click(screen.getByRole("button", { name: "전체 2" }));
    expect((await rowTexts())[1]).toEqual(["시트 나", "워크스페이스 나", "-", "0명", "0", "-", "14일 전"]);
  });

  it("shows the owner and a progress bar 48px wide, sorting by progress with 「-」 last [f5-2차-2]", async () => {
    const router = open();
    const [first] = await bodyRows();
    const bar = within(first).getByRole("meter", { name: "완료율 63%" });
    expect(bar).toHaveAttribute("aria-valuenow", "63");
    expect(bar).toHaveClass("w-12");
    const header = () => screen.getByRole("columnheader", { name: /완료율/ });
    await userEvent.click(within(header()).getByRole("button"));
    expect(router.state.location.search).toContain("sort=progress%3Aasc");
    expect(await firstCells()).toEqual(["스페이스 나", "스페이스 가", "스페이스 다"]);
    await userEvent.click(within(header()).getByRole("button"));
    expect(await firstCells()).toEqual(["스페이스 가", "스페이스 나", "스페이스 다"]);
  });

  it("shows the 완료율 of a sheet with a Status column and 「-」 without one [f5-14 f4-35]", async () => {
    serveDashboard((period) =>
      buildDashboard(period, {
        tools: {
          jira: jiraTool(period),
          smartsheet: smartsheetTool(period, {
            quiet: [
              { id: "s:2", name: "시트 나", last_day: null, workspace: "워크스페이스 나", owner: null, progress: { done: 6, total: 8 } },
              { id: "s:3", name: "시트 다", last_day: null, workspace: "워크스페이스 나", owner: null, progress: null },
            ],
          }),
        },
      }),
    );
    renderApp("/projects?from=2026-12-01&to=2026-12-10&tool=s&f=quiet");
    expect(await rowTexts()).toEqual([
      ["시트 나", "워크스페이스 나", "-", "0명", "0", "75%", "기록 없음"],
      ["시트 다", "워크스페이스 나", "-", "0명", "0", "-", "기록 없음"],
    ]);
    expect(screen.getByRole("meter", { name: "완료율 75%" })).toBeInTheDocument();
    expect(screen.getByRole("main").textContent).not.toContain("진행율");
  });

  it("searches by name and writes q", async () => {
    const router = open();
    await table();
    await userEvent.type(screen.getByRole("searchbox", { name: "이름 검색" }), "나");
    expect(await firstCells()).toEqual(["스페이스 나"]);
    expect(router.state.location.search).toContain("q=");
  });

  it("cycles a column asc, desc, off and drops a workspace sort on Jira", async () => {
    const router = open();
    await table();
    const header = () => screen.getByRole("columnheader", { name: /참여자/ });
    await userEvent.click(within(header()).getByRole("button"));
    expect(header()).toHaveAttribute("aria-sort", "ascending");
    expect(router.state.location.search).toContain("sort=people%3Aasc");
    expect(await firstCells()).toEqual(["스페이스 다", "스페이스 나", "스페이스 가"]);
    await userEvent.click(within(header()).getByRole("button"));
    expect(header()).toHaveAttribute("aria-sort", "descending");
    await userEvent.click(within(header()).getByRole("button"));
    expect(router.state.location.search).not.toContain("sort");
    expect(await firstCells()).toEqual(["스페이스 가", "스페이스 나", "스페이스 다"]);

    await userEvent.click(within(toolGroup()).getByRole("button", { name: "Smartsheet" }));
    await userEvent.click(within(screen.getByRole("columnheader", { name: /워크스페이스/ })).getByRole("button"));
    expect(router.state.location.search).toContain("sort=ws%3Aasc");
    await userEvent.click(within(toolGroup()).getByRole("button", { name: "Jira" }));
    expect(router.state.location.search).not.toContain("sort");
  });

  it("opens the participants panel from a row with Enter", async () => {
    serveDashboard();
    const requests = serveUnit();
    renderApp(`/projects?${PERIOD}`);
    const [row] = await bodyRows();
    row.focus();
    await userEvent.keyboard("{Enter}");
    const panel = await screen.findByRole("dialog");
    expect(panel).toHaveAccessibleName("스페이스 가");
    await waitFor(() => expect(requests).toEqual([{ id: "j:1", from: "2026-12-01", to: "2026-12-10" }]));
  });

  it("keeps tool, filter, search and sort when leaving the tab and coming back [A4-14]", async () => {
    const router = open(`&tool=s&f=quiet&q=${encodeURIComponent("나")}&sort=name%3Adesc`);
    await table();
    await userEvent.click(screen.getByRole("link", { name: "개요" }));
    await screen.findByRole("heading", { name: "개요" });
    await userEvent.click(screen.getByRole("link", { name: "프로젝트 현황" }));
    await table();
    const params = new URLSearchParams(router.state.location.search);
    expect(params.get("tool")).toBe("s");
    expect(params.get("f")).toBe("quiet");
    expect(params.get("q")).toBe("나");
    expect(params.get("sort")).toBe("name:desc");
    expect(params.get("from")).toBe("2026-12-01");
  });

  it("does not take the people page's filter and search", async () => {
    serveDashboard();
    const router = renderApp(`/people?${PERIOD}&f=idle&q=zz`);
    await screen.findByRole("heading", { name: "이용자별 현황" });
    await userEvent.click(screen.getByRole("link", { name: "프로젝트 현황" }));
    await table();
    const params = new URLSearchParams(router.state.location.search);
    expect(params.get("q")).toBeNull();
    expect(params.get("f")).toBeNull();
    expect(params.get("from")).toBe("2026-12-01");
  });

  it("shows the tool error instead of the table", async () => {
    serveDashboard((period) =>
      buildDashboard(period, {
        tools: { jira: null, smartsheet: buildDashboard(period).tools.smartsheet },
        J: { at: 0, error: "Jira 연결 실패", stale: null, last_run: null, fill_error: null },
      }),
    );
    renderApp(`/projects?${PERIOD}`);
    expect(await screen.findByText(/Jira 연결 실패/)).toBeInTheDocument();
    expect(screen.queryByRole("table", { name: "프로젝트 현황" })).not.toBeInTheDocument();
  });

  it("says 해당 없음 for an empty result", async () => {
    serveDashboard((period) =>
      buildDashboard(period, { tools: { jira: jiraTool(period, { tree: [], quiet: [] }), smartsheet: null } }),
    );
    renderApp(`/projects?${PERIOD}`);
    expect(await screen.findByText("해당 없음")).toBeInTheDocument();
  });
});
