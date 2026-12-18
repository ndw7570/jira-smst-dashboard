import { act, cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ToolStatus } from "../api/dashboard";
import { buildDashboard, jiraTool, serveDashboard, smartsheetTool } from "../test/fixtures/dashboard";
import { renderApp } from "../test/renderApp";
import { fail, ok, operator, server } from "../test/server";

const PATH = "/?from=2026-12-01&to=2026-12-10";
const ACCEPTED = "요청했습니다. 20초 안에 시작합니다. 결과는 새로고침으로 확인하세요";

const asTier = (tier: string) => server.use(http.get("*/users/me/", () => ok({ ...operator, tier })));

const panel = () => screen.findByRole("region", { name: "수집 상태" });

function serveCollect(respond: (body: unknown) => Response) {
  const bodies: unknown[] = [];
  server.use(
    http.post("*/api/usage/collect/full/", async ({ request }) => {
      const body = await request.json();
      bodies.push(body);
      return respond(body);
    }),
  );
  return bodies;
}

function waitResponse(message: string, seconds: number) {
  return HttpResponse.json(
    { success: false, code: "COLLECT_WAIT", code_no: 42902, message, errors: [], request_id: "test" },
    { status: 429, headers: { "Retry-After": String(seconds) } },
  );
}

async function openMenu() {
  const area = await panel();
  await userEvent.click(within(area).getByRole("button", { name: "수집 관리" }));
  return area;
}

describe("collect panel hidden menu", () => {
  it("is absent for operators and admins", async () => {
    for (const tier of ["operator", "admin"]) {
      asTier(tier);
      serveDashboard();
      renderApp(PATH);
      const area = await panel();
      await waitFor(() => expect(area).toHaveTextContent("마지막 회차"));
      expect(within(area).queryByRole("button", { name: "수집 관리" })).toBeNull();
      cleanup();
    }
  });

  it("shows a muted icon-only button to the system admin and opens a menu per tool", async () => {
    asTier("master");
    serveDashboard();
    renderApp(PATH);
    const area = await openMenu();
    const items = within(area).getAllByRole("button", { name: /전체 수집 다시 시도/ });
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent("Jira");
    expect(items[1]).toHaveTextContent("Smartsheet");
  });

  it("posts the tool and shows the 202 text as one line", async () => {
    asTier("master");
    serveDashboard();
    const bodies = serveCollect(() => ok({ tool: "jira", requested_at: 1797471000000 }));
    renderApp(PATH);
    const area = await openMenu();
    await userEvent.click(within(area).getByRole("button", { name: "Jira 전체 수집 다시 시도" }));
    expect(await within(area).findByText(ACCEPTED)).toBeInTheDocument();
    expect(bodies).toEqual([{ tool: "jira" }]);
  });

  it("shows another failure text as it is", async () => {
    asTier("master");
    serveDashboard();
    serveCollect(() => fail(403, "PERMISSION_DENIED", "시스템 관리자만 할 수 있습니다."));
    renderApp(PATH);
    const area = await openMenu();
    await userEvent.click(within(area).getByRole("button", { name: "Smartsheet 전체 수집 다시 시도" }));
    expect(await within(area).findByText("시스템 관리자만 할 수 있습니다.")).toBeInTheDocument();
  });
});

describe("collect panel 429 lock", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"], shouldAdvanceTime: true });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("shows the message, disables that tool's item and re-enables it after Retry-After", async () => {
    asTier("master");
    serveDashboard();
    serveCollect(() => waitResponse("40초 뒤 다시 요청하세요", 40));
    renderApp(PATH);
    const area = await panel();
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await user.click(within(area).getByRole("button", { name: "수집 관리" }));
    await user.click(within(area).getByRole("button", { name: "Jira 전체 수집 다시 시도" }));
    expect(await within(area).findByText("40초 뒤 다시 요청하세요")).toBeInTheDocument();
    expect(within(area).getByRole("button", { name: "Jira 전체 수집 다시 시도" })).toBeDisabled();
    expect(within(area).getByRole("button", { name: "Smartsheet 전체 수집 다시 시도" })).toBeEnabled();
    act(() => {
      vi.advanceTimersByTime(39_000);
    });
    expect(within(area).getByRole("button", { name: "Jira 전체 수집 다시 시도" })).toBeDisabled();
    act(() => {
      vi.advanceTimersByTime(1_000);
    });
    await waitFor(() => expect(within(area).getByRole("button", { name: "Jira 전체 수집 다시 시도" })).toBeEnabled());
  });
});

describe("collect panel fill error line", () => {
  const failedFill = { error: "토큰 만료", at: Date.UTC(2026, 11, 17, 0, 20) };

  it("shows 활동 채우기 실패 under Jira and leaves the status dot alone", async () => {
    const healthy: ToolStatus = { at: Date.UTC(2026, 11, 17, 0, 20), error: null, stale: null, last_run: null, fill_error: null };
    serveDashboard((period) => buildDashboard(period, { J: { ...healthy, fill_error: failedFill }, S: healthy }));
    renderApp(PATH);
    const area = await panel();
    await waitFor(() => expect(area).toHaveTextContent("활동 채우기 실패 12-17 09:20 · 토큰 만료"));
    expect(screen.getAllByTestId("status-dot")[0]).toHaveAttribute("data-state", "ok");
  });

  it("is hidden when fill_error is null", async () => {
    serveDashboard();
    renderApp(PATH);
    const area = await panel();
    await waitFor(() => expect(area).toHaveTextContent("마지막 회차"));
    expect(area).not.toHaveTextContent("활동 채우기 실패");
  });
});

describe("overview fill notice", () => {
  it("shows 채우는 중 with the days left and hides at 0", async () => {
    serveDashboard((period) =>
      buildDashboard(period, { tools: { jira: jiraTool(period, { fill_pending: 3 }), smartsheet: smartsheetTool(period) } }),
    );
    renderApp(PATH);
    expect(await screen.findByText("Jira 활동 채우는 중 · 3일 남음 (새로고침으로 확인)")).toBeInTheDocument();
  });

  it("is absent when fill_pending is 0", async () => {
    serveDashboard();
    renderApp(PATH);
    await panel();
    await waitFor(() => expect(screen.getByRole("region", { name: "Jira 계정" })).toBeInTheDocument());
    expect(screen.queryByText(/활동 채우는 중/)).toBeNull();
  });
});
