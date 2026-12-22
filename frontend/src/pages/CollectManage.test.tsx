import { act, cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ToolStatus } from "../api/dashboard";
import { buildDashboard, jiraTool, serveDashboard, smartsheetTool } from "../test/fixtures/dashboard";
import { renderApp } from "../test/renderApp";
import { fail, ok, operator, server } from "../test/server";

const PATH = "/?from=2026-12-01&to=2026-12-10";
const ACCEPTED = "요청됨, 20초 안에 시작";

const asTier = (tier: string) => server.use(http.get("*/users/me/", () => ok({ ...operator, tier })));

const strip = () => screen.findByRole("region", { name: "수집 상태" });

async function panel(user: { click: (element: Element) => Promise<void> } = userEvent) {
  await user.click(within(await strip()).getByRole("button"));
  return screen.findByRole("dialog", { name: "수집 상태" });
}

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

describe("collect panel admin buttons [f5 v0.0.5-1차-6]", () => {
  it("are absent for operators and admins [A4-19]", async () => {
    for (const tier of ["operator", "admin"]) {
      asTier(tier);
      serveDashboard();
      renderApp(PATH);
      const area = await panel();
      await waitFor(() => expect(area).toHaveTextContent("마지막 수집"));
      expect(within(area).queryByRole("button", { name: /전체 수집 다시 시도/ })).toBeNull();
      expect(screen.queryByRole("button", { name: "수집 관리" })).toBeNull();
      cleanup();
    }
  });

  it("sit inside the panel for the system admin, one per tool, and not on the overview", async () => {
    asTier("master");
    serveDashboard();
    renderApp(PATH);
    await waitFor(async () => expect(await strip()).toHaveTextContent("Jira 정상"));
    expect(screen.queryByRole("button", { name: /전체 수집 다시 시도/ })).toBeNull();
    const area = await panel();
    const items = within(area).getAllByRole("button", { name: /전체 수집 다시 시도/ });
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent("Jira");
    expect(items[1]).toHaveTextContent("Smartsheet");
  });

  it("posts the tool and shows the 202 text as one line [A4-19]", async () => {
    asTier("master");
    serveDashboard();
    const bodies = serveCollect(() => ok({ tool: "jira", requested_at: 1797471000000 }));
    renderApp(PATH);
    const area = await panel();
    await userEvent.click(within(area).getByRole("button", { name: "Jira 전체 수집 다시 시도" }));
    expect(await within(area).findByText(ACCEPTED)).toBeInTheDocument();
    expect(bodies).toEqual([{ tool: "jira" }]);
  });

  it("shows another failure text as it is", async () => {
    asTier("master");
    serveDashboard();
    serveCollect(() => fail(403, "PERMISSION_DENIED", "시스템 관리자만 할 수 있습니다."));
    renderApp(PATH);
    const area = await panel();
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

  it("shows the message, disables that tool's item and re-enables it after Retry-After [A4-19]", async () => {
    asTier("master");
    serveDashboard();
    serveCollect(() => waitResponse("40초 뒤 다시 요청", 40));
    renderApp(PATH);
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const area = await panel(user);
    await user.click(within(area).getByRole("button", { name: "Jira 전체 수집 다시 시도" }));
    expect(await within(area).findByText("40초 뒤 다시 요청")).toBeInTheDocument();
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
    await waitFor(() => expect(area).toHaveTextContent("활동 채우기 실패 12-17 09:20, 토큰 만료"));
    expect(screen.getAllByTestId("status-dot")[0]).toHaveAttribute("data-state", "ok");
  });

  it("is hidden when fill_error is null", async () => {
    serveDashboard();
    renderApp(PATH);
    const area = await panel();
    await waitFor(() => expect(area).toHaveTextContent("마지막 수집"));
    expect(area).not.toHaveTextContent("활동 채우기 실패");
  });
});

describe("overview fill notice", () => {
  it("shows 채우는 중 with the days left and hides at 0", async () => {
    serveDashboard((period) =>
      buildDashboard(period, { tools: { jira: jiraTool(period, { fill_pending: 3 }), smartsheet: smartsheetTool(period) } }),
    );
    renderApp(PATH);
    expect(await screen.findByText("Jira 활동 채우는 중 · 3일 남음")).toBeInTheDocument();
  });

  it("is absent when fill_pending is 0", async () => {
    serveDashboard();
    renderApp(PATH);
    await strip();
    await waitFor(() => expect(screen.getByRole("region", { name: "계정 · 두 도구" })).toBeInTheDocument());
    expect(screen.queryByText(/활동 채우는 중/)).toBeNull();
  });
});
