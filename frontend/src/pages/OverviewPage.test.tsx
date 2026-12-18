import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http } from "msw";
import { describe, expect, it } from "vitest";
import type { Dashboard, ReclaimedAccount, ToolStatus } from "../api/dashboard";
import { CHART_COLORS, echarts } from "../charts/echarts";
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
  reason: "inactive",
  changed_at: null,
  last: null,
  ...overrides,
});

describe("overview #1 account cards", () => {
  it("shows accounts 중 미사용 unused with a % badge, ● 사용 ○ 미사용 and 목록 밖 활동", async () => {
    open();
    const jira = await region("Jira 계정");
    expect(jira).toHaveTextContent("12중 미사용4");
    expect(within(jira).getByText("33%")).toBeInTheDocument();
    expect(jira).toHaveTextContent("● 사용 8");
    expect(jira).toHaveTextContent("○ 미사용 4");
    expect(within(jira).getByRole("img", { name: "사용 8명, 미사용 4명" })).toBeInTheDocument();
    expect(jira).toHaveTextContent("목록 밖 활동 1명");
    const ss = await region("Smartsheet 계정");
    expect(ss).toHaveTextContent("10중 미사용4");
    expect(within(ss).getByText("40%")).toBeInTheDocument();
    expect(ss).not.toHaveTextContent("목록 밖 활동");
  });

  it("draws the server numbers as they are and rounds the % half up", async () => {
    open((period) =>
      buildDashboard(period, {
        tools: { jira: jiraTool(period, { accounts: 8, used: 9, unused: 1 }), smartsheet: smartsheetTool(period) },
      }),
    );
    const jira = await region("Jira 계정");
    expect(jira).toHaveTextContent("8중 미사용1");
    expect(within(jira).getByText("13%")).toBeInTheDocument();
    expect(jira).toHaveTextContent("● 사용 9");
  });
});

describe("overview #2 reclaim card", () => {
  it("shows 회수 / 신규 from reclaim_total and 남은 대상", async () => {
    open((period) => buildDashboard(period, { reclaim_total: { target: 1, reclaimed: 7, new: 3, remaining: 99 } }));
    const card = await region("계정 회수");
    expect(card).toHaveTextContent("직전 같은 기간 대비");
    expect(card).toHaveTextContent("7 / 3");
    expect(card).toHaveTextContent("회수 / 신규");
    expect(card).toHaveTextContent("남은 대상 99명");
  });

  it("shows - and the note of each tool when history is short", async () => {
    open((period) =>
      buildDashboard(period, {
        tools: {
          jira: jiraTool(period, {
            reclaim: { target: null, reclaimed: null, new: null, remaining: 4, note: "계정 목록 저장 전", reclaimed_list: [], new_list: [] },
          }),
          smartsheet: smartsheetTool(period),
        },
        reclaim_total: { target: null, reclaimed: null, new: null, remaining: 8 },
      }),
    );
    const card = await region("계정 회수");
    expect(card).toHaveTextContent(/^계정 회수직전 같은 기간 대비-회수 \/ 신규/);
    expect(card).toHaveTextContent("Jira: 계정 목록 저장 전");
    expect(card).not.toHaveTextContent("Smartsheet:");
    expect(card).toHaveTextContent("남은 대상 8명");
  });
});

describe("overview #3 items card", () => {
  it("shows 활동 건수, 1인당 a : b and the 티켓 · 행 bars", async () => {
    open();
    const card = await region("활동 건수");
    expect(card).toHaveTextContent("1인당 5 : 10");
    expect(within(card).getByRole("img", { name: "티켓 40" })).toBeInTheDocument();
    expect(within(card).getByRole("img", { name: "행 60" })).toBeInTheDocument();
  });
});

describe("overview #4 treemaps", () => {
  it("shows the heads, legend, tiles and the footer line", async () => {
    open();
    const jira = await region("Jira 트리맵");
    expect(jira).toHaveTextContent("스페이스 = 프로젝트 › 티켓");
    expect(jira).toHaveTextContent("최근 활동7일 내8~14일15일 이상");
    expect(jira).toHaveTextContent("스페이스6활동 4");
    expect(jira).toHaveTextContent("프로젝트6활동 4");
    expect(jira).toHaveTextContent("티켓40활동");
    expect(jira).toHaveTextContent(
      "클릭: 하위 이동 · 하단 경로: 상위 이동 · 크기: 활동 티켓 수 · 활동 없는 스페이스 1개 제외",
    );
    const ss = await region("Smartsheet 트리맵");
    expect(ss).toHaveTextContent("워크스페이스 › 시트 › 행");
    expect(ss).toHaveTextContent("워크스페이스3활동 2");
    expect(ss).toHaveTextContent("시트9활동 5");
    expect(ss).toHaveTextContent("행60활동");
    expect(ss).toHaveTextContent("크기: 활동 행 수 · 활동 없는 시트 1개 제외");
  });

  it("draws the drill-down treemap with the recency colours", async () => {
    open();
    const jira = await region("Jira 트리맵");
    const element = await within(jira).findByRole("img", { name: "Jira 트리맵 그림" });
    const chart = echarts.getInstanceByDom(element);
    if (!chart) throw new Error("chart missing");
    const series = (chart.getOption().series as { leafDepth: number; nodeClick: string; data: { itemStyle: { color: string } }[] }[])[0];
    expect(series.leafDepth).toBe(1);
    expect(series.nodeClick).toBe("zoomToNode");
    expect(series.data.map((node) => node.itemStyle.color)).toEqual([CHART_COLORS.light.jira3, CHART_COLORS.light.jira]);
  });

  it("opens 표로 보기 from the keyboard", async () => {
    open();
    const jira = await region("Jira 트리맵");
    const toggle = within(jira).getByRole("button", { name: "표로 보기" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    toggle.focus();
    await userEvent.keyboard("{Enter}");
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    const table = within(jira).getByRole("table");
    const rows = within(table).getAllByRole("row").map((row) => row.textContent);
    expect(rows).toEqual(["단위활동 건수최근 활동", "스페이스 가25오늘", "스페이스 나159일 전"]);
    const ss = await region("Smartsheet 트리맵");
    await userEvent.click(within(ss).getByRole("button", { name: "표로 보기" }));
    expect(within(within(ss).getByRole("table")).getAllByRole("row").map((row) => row.textContent)).toEqual([
      "단위활동 건수최근 활동",
      "워크스페이스 가601일 전",
      "워크스페이스 가 › 시트 가601일 전",
    ]);
  });

  it("says 해당 데이터 없음 for an empty tree", async () => {
    open((period) =>
      buildDashboard(period, { tools: { jira: jiraTool(period, { tree: [] }), smartsheet: smartsheetTool(period) } }),
    );
    const jira = await region("Jira 트리맵");
    expect(jira).toHaveTextContent("해당 데이터 없음");
    expect(within(jira).queryByRole("img", { name: "Jira 트리맵 그림" })).not.toBeInTheDocument();
  });
});

describe("overview #5 level table", () => {
  it("compares the levels side by side with 구분 in the middle", async () => {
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
  it("shows four cells per tool and the 직전 / 조회 periods", async () => {
    open();
    const card = await region("계정 회수 상세");
    expect(card).toHaveTextContent("직전 11.21-11.30 / 조회 12.01-12.10");
    const jira = within(card).getByRole("region", { name: "Jira 회수" });
    expect(jira).toHaveTextContent("회수 대상3회수1신규2남은 대상4");
    const ss = within(card).getByRole("region", { name: "Smartsheet 회수" });
    expect(ss).toHaveTextContent("회수 대상2회수1신규0남은 대상4");
  });

  it("shows the reclaimed and new tables with the three kinds of 회수일", async () => {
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
      "이름회수일사유최근 활동",
      "사용자 0112-08비활성활동 없음",
      "사용자 0212-06 ~ 12-09 사이-오늘",
      "사용자 03--15일 전",
    ]);
    expect(within(added).getAllByRole("row").map((row) => row.textContent)).toEqual(["이름들어온 날", "사용자 1112-09"]);
    const ss = within(card).getByRole("region", { name: "Smartsheet 회수" });
    const [ssReclaimed, ssAdded] = within(ss).getAllByRole("table");
    expect(within(ssReclaimed).getAllByRole("row")[1]).toHaveTextContent("사용자 0812-06 11:30좌석 변경12일 전");
    expect(ssAdded).toHaveTextContent("없음");
  });

  it("shows 5 rows and 모두 보기 for the rest", async () => {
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
    const more = within(jira).getByRole("button", { name: "모두 보기" });
    await userEvent.click(more);
    expect(within(reclaimed).getAllByRole("row")).toHaveLength(8);
    expect(more).toHaveAttribute("aria-expanded", "true");
  });

  it("shows - and the note in a dashed box when history is short", async () => {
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

describe("overview #7 collect panel", () => {
  it("shows the reference time, the last run and the delay notice per tool", async () => {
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
    const panel = await region("수집 상태");
    await waitFor(() => expect(panel).toHaveTextContent("Jira기준 시각2026-12-17 09:20마지막 회차성공 · 2026-12-17 09:20"));
    expect(panel).toHaveTextContent("Jira 갱신 지연: 마지막 성공 09:00(KST)");
    expect(panel).toHaveTextContent("Smartsheet기준 시각-마지막 회차실패 · 2026-12-17 09:20 · 토큰 만료");
  });

  it("says 회차 없음 without a run", async () => {
    open();
    const panel = await region("수집 상태");
    await waitFor(() => expect(panel).toHaveTextContent("마지막 회차회차 없음"));
  });
});

describe("overview #8 notice lines", () => {
  it("shows 이후 활동만 when history starts after the period and the accounts note", async () => {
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
    await region("Jira 계정");
    expect(screen.queryByText(/이후 활동만/)).not.toBeInTheDocument();
  });
});

describe("overview #16 errors", () => {
  it("shows the error only in the failed tool's places", async () => {
    open((period) =>
      buildDashboard(period, {
        tools: { jira: null, smartsheet: smartsheetTool(period) },
        J: { at: null, error: "Jira 인증 실패", stale: null, last_run: null, fill_error: null },
        reclaim_total: { target: null, reclaimed: null, new: null, remaining: null },
      }),
    );
    const jira = await region("Jira 계정");
    expect(within(jira).getByRole("alert")).toHaveTextContent("데이터를 불러오지 못했습니다. Jira 인증 실패");
    expect(within(await region("Jira 트리맵")).getByRole("alert")).toHaveTextContent("Jira 인증 실패");
    const detail = await region("계정 회수 상세");
    expect(within(within(detail).getByRole("region", { name: "Jira 회수" })).getByRole("alert")).toBeInTheDocument();
    expect(await region("Smartsheet 계정")).toHaveTextContent("10중 미사용4");
    expect(within(await region("Smartsheet 트리맵")).queryByRole("alert")).not.toBeInTheDocument();
    expect(await region("활동 건수")).toHaveTextContent("1인당 - : 10");
    expect(await region("계정 회수")).toHaveTextContent("남은 대상 -");
  });

  it("says 두 도구 모두 조회 실패 when both fail", async () => {
    open((period) =>
      buildDashboard(period, {
        tools: { jira: null, smartsheet: null },
        J: { at: null, error: "Jira 인증 실패", stale: null, last_run: null, fill_error: null },
        S: { at: null, error: "Smartsheet 토큰 오류", stale: null, last_run: null, fill_error: null },
        reclaim_total: { target: null, reclaimed: null, new: null, remaining: null },
      }),
    );
    expect(await screen.findByText("데이터를 불러오지 못했습니다. 두 도구 모두 조회 실패")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Jira 계정" })).not.toBeInTheDocument();
    expect(await region("수집 상태")).toBeInTheDocument();
  });

  it("shows the reason when the first load fails", async () => {
    server.use(http.get("*/api/usage/dashboard/", () => fail(500, "SERVER_ERROR", "서버 오류")));
    renderApp(PATH);
    expect(await screen.findByText("데이터를 불러오지 못했습니다. 서버 오류")).toBeInTheDocument();
  });

  it("asks for the period in the URL", async () => {
    const requests = open();
    await region("Jira 계정");
    expect(requests).toContainEqual({ from: "2026-12-01", to: "2026-12-10" });
  });
});
