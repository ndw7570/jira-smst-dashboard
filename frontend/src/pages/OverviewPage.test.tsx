import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { HttpResponse, delay, http } from "msw";
import { RouterProvider, createMemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { refreshKey } from "../api/client";
import type { R } from "../api/types";
import { routes } from "../router";
import { fail, ok, server } from "../test/server";
import { setViewport } from "../test/viewport";

const golden: R = JSON.parse(
  readFileSync(resolve(import.meta.dirname, "../../../backend/usage/tests/golden/expected.json"), "utf8"),
);

const run = { kind: "incremental", status: "ok", started_at: 1_700_000_000_000, finished_at: 1_700_000_005_000, error: null };
const healthy = { at: golden.now - 60_000, error: null, stale: null };
const site = { jira: "interx-jira", smartsheet: "INTERX 플랜" };

interface Scene {
  J: Record<string, unknown>;
  S: Record<string, unknown>;
  R: R;
}

function scene(overrides: Partial<Scene> = {}): Scene {
  return { J: healthy, S: { ...healthy, at: golden.now - 120_000 }, R: golden, ...overrides };
}

function statusBody(s: Scene) {
  return {
    J: { ...s.J, last_run: run },
    S: { ...s.S, last_run: { ...run, status: "failed", error: "인증 실패" } },
  };
}

function serve(current: () => Scene) {
  const calls = { dashboard: 0, status: 0 };
  server.use(
    http.get("*/api/usage/dashboard/", () => {
      calls.dashboard += 1;
      const s = current();
      return ok({ R: s.R, J: s.J, S: s.S, site });
    }),
    http.get("*/api/usage/status/", () => {
      calls.status += 1;
      return ok(statusBody(current()));
    }),
  );
  return calls;
}

function renderOverview() {
  setViewport(1440);
  sessionStorage.setItem(refreshKey, "r0");
  const router = createMemoryRouter(routes, { initialEntries: ["/"] });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

afterEach(() => {
  vi.useRealTimers();
});

describe("overview data", () => {
  it("shows a per-tool error box when a tool has no successful run yet", async () => {
    const s = scene({ R: { ...golden, J: null }, J: { at: null, error: "아직 수집 전입니다", stale: null } });
    serve(() => s);
    renderOverview();
    const jira = await screen.findByRole("region", { name: "Jira" });
    expect(await within(jira).findByText("데이터를 불러오지 못했습니다.", { exact: false })).toBeInTheDocument();
    expect(within(jira).getByText("아직 수집 전입니다", { exact: false })).toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "Smartsheet" })).getByText("7일 사용률")).toBeInTheDocument();
  });

  it("keeps the cards and adds one notice line when only stale", async () => {
    const notice = "Smartsheet 갱신 지연: 마지막 성공 14:02(KST)";
    const s = scene({ S: { at: golden.now - 900_000, error: null, stale: notice } });
    serve(() => s);
    renderOverview();
    const panel = await screen.findByRole("region", { name: "수집 상태" });
    expect(await within(panel).findByText(notice)).toBeInTheDocument();
    expect(await screen.findAllByText("7일 사용률")).toHaveLength(2);
    expect(screen.getAllByText(notice)).toHaveLength(1);
    expect(screen.queryByText("데이터를 불러오지 못했습니다.", { exact: false })).not.toBeInTheDocument();
  });

  it("puts Jira on the left and Smartsheet on the right with site subtitles and the period line", async () => {
    serve(() => scene());
    renderOverview();
    const jira = await screen.findByRole("region", { name: "Jira" });
    const sheet = screen.getByRole("region", { name: "Smartsheet" });
    expect(jira.compareDocumentPosition(sheet) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(await within(jira).findByText("interx-jira", { exact: false })).toBeInTheDocument();
    expect(within(sheet).getByText("INTERX 플랜", { exact: false })).toBeInTheDocument();
    expect(within(jira).getByText("30일 갱신 작업")).toBeInTheDocument();
    expect(within(sheet).getByText("30일 수정 행")).toBeInTheDocument();
    expect(await screen.findByText("조회 기간", { exact: false })).toHaveTextContent("활성 판단");
    expect(screen.getByText("조회 기간", { exact: false })).toHaveTextContent("(최근 7일)");
    expect(screen.getByRole("list", { name: "범례" })).toHaveTextContent("미사용");
  });

  it("shows the collect panel with the last run of each tool", async () => {
    serve(() => scene());
    renderOverview();
    const panel = await screen.findByRole("region", { name: "수집 상태" });
    expect(await within(panel).findByText("인증 실패", { exact: false })).toBeInTheDocument();
    expect(within(panel).getByText("성공", { exact: false })).toBeInTheDocument();
    expect(within(panel).getByText("실패", { exact: false })).toBeInTheDocument();
  });

  it("stores neither tokens nor data in browser storage", async () => {
    serve(() => scene());
    renderOverview();
    await screen.findByRole("region", { name: "Jira" });
    const stored = [localStorage, sessionStorage]
      .flatMap((store) => Object.keys(store).map((key) => `${key}=${store.getItem(key)}`))
      .join("\n");
    expect(stored).not.toContain(golden.persons[0].name);
    expect(stored).not.toContain("persons");
  });
});

describe("status dot", () => {
  it.each([
    ["ok", {}, {}, "ok", null],
    ["stale", { stale: "Jira 갱신 지연: 마지막 성공 14:02(KST)" }, {}, "stale", "갱신 지연"],
    ["error", {}, { at: null, error: "아직 수집 전입니다" }, "error", "수집 전/실패"],
  ])("%s", async (_name, j, sOver, state, tag) => {
    serve(() => scene({ J: { ...healthy, ...j }, S: { ...healthy, ...sOver } }));
    renderOverview();
    const dot = await screen.findByTestId("status-dot");
    await vi.waitFor(() => expect(dot).toHaveAttribute("data-state", state));
    if (tag) expect(within(screen.getByRole("banner")).getByText(tag)).toBeInTheDocument();
  });

  it("is neutral before the first response", async () => {
    server.use(
      http.get("*/api/usage/dashboard/", async () => {
        await delay("infinite");
        return HttpResponse.json({});
      }),
      http.get("*/api/usage/status/", async () => {
        await delay("infinite");
        return HttpResponse.json({});
      }),
    );
    renderOverview();
    expect(await screen.findByTestId("status-dot")).toHaveAttribute("data-state", "idle");
    expect(within(screen.getByRole("banner")).getByText("불러오는 중")).toBeInTheDocument();
  });

  it("uses the older of the two times as the single reference time", async () => {
    serve(() => scene());
    renderOverview();
    const stamp = await within(await screen.findByRole("banner")).findByText(/^기준 시각 \d{4}-\d{2}-\d{2} \d{2}:\d{2}$/);
    const older = new Date(golden.now - 120_000);
    const pad = (n: number) => String(n).padStart(2, "0");
    expect(stamp).toHaveTextContent(
      `${older.getFullYear()}-${pad(older.getMonth() + 1)}-${pad(older.getDate())} ${pad(older.getHours())}:${pad(older.getMinutes())}`,
    );
  });
});

describe("buttons", () => {
  it("disables refresh and PDF until the first response, then enables both", async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      http.get("*/api/usage/dashboard/", async () => {
        await gate;
        return ok({ R: golden, J: scene().J, S: scene().S, site });
      }),
      http.get("*/api/usage/status/", () => ok(statusBody(scene()))),
    );
    renderOverview();
    expect(await screen.findByRole("button", { name: "새로고침" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "PDF 저장" })).toBeDisabled();
    release();
    await vi.waitFor(() => expect(screen.getByRole("button", { name: "새로고침" })).toBeEnabled());
    expect(screen.getByRole("button", { name: "PDF 저장" })).toBeEnabled();
  });

  it("refreshes the dashboard on click and keeps the old screen with a status tag", async () => {
    let slow = false;
    let dashboardCalls = 0;
    server.use(
      http.get("*/api/usage/dashboard/", async () => {
        dashboardCalls += 1;
        if (slow) await delay(150);
        return ok({ R: golden, J: scene().J, S: scene().S, site });
      }),
      http.get("*/api/usage/status/", () => ok(statusBody(scene()))),
    );
    renderOverview();
    await screen.findByRole("region", { name: "Jira" });
    slow = true;
    await userEvent.click(screen.getByRole("button", { name: "새로고침" }));
    expect(await screen.findByText("새로고침 중 · 기존 화면 유지")).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Jira" })).toBeInTheDocument();
    await vi.waitFor(() => expect(screen.queryByText("새로고침 중 · 기존 화면 유지")).not.toBeInTheDocument());
    expect(dashboardCalls).toBe(2);
  });

  it("keeps the screen and shows an error notice when a refetch fails", async () => {
    let broken = false;
    server.use(
      http.get("*/api/usage/dashboard/", () =>
        broken ? fail(500, "INTERNAL", "서버 오류") : ok({ R: golden, J: scene().J, S: scene().S, site }),
      ),
      http.get("*/api/usage/status/", () => ok(statusBody(scene()))),
    );
    renderOverview();
    await screen.findByRole("region", { name: "Jira" });
    broken = true;
    await userEvent.click(screen.getByRole("button", { name: "새로고침" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("데이터를 불러오지 못했습니다.");
    expect(screen.getByRole("region", { name: "Jira" })).toBeInTheDocument();
  });

  it("shows an error box when the first load fails", async () => {
    server.use(
      http.get("*/api/usage/dashboard/", () => fail(500, "INTERNAL", "서버 오류")),
      http.get("*/api/usage/status/", () => fail(500, "INTERNAL", "서버 오류")),
    );
    renderOverview();
    expect(await screen.findByRole("alert")).toHaveTextContent("데이터를 불러오지 못했습니다.");
    expect(screen.getByRole("button", { name: "새로고침" })).toBeDisabled();
  });
});

describe("polling", () => {
  async function tick(ms: number) {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(ms);
    });
  }

  async function startPolling(current: () => Scene) {
    const calls = serve(current);
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    renderOverview();
    await vi.waitFor(() => expect(calls.dashboard).toBe(1));
    await vi.waitFor(() => expect(calls.status).toBe(1));
    return calls;
  }

  it("polls status every 20s and does not refetch the dashboard while the times stay the same", async () => {
    const calls = await startPolling(() => scene());
    await tick(20_000);
    await vi.waitFor(() => expect(calls.status).toBe(2));
    await tick(20_000);
    await vi.waitFor(() => expect(calls.status).toBe(3));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 150));
    });
    expect(calls.dashboard).toBe(1);
  });

  it("refetches the dashboard when a tool's time changes", async () => {
    let current = scene();
    const calls = await startPolling(() => current);
    current = scene({ J: { ...healthy, at: golden.now + 1000 } });
    await tick(20_000);
    await vi.waitFor(() => expect(calls.dashboard).toBe(2));
  });

  it("keeps the screen and shows an error notice when a status poll fails", async () => {
    const calls = await startPolling(() => scene());
    server.use(http.get("*/api/usage/status/", () => fail(500, "INTERNAL", "서버 오류")));
    await tick(20_000);
    expect(await screen.findByRole("alert")).toHaveTextContent("데이터를 불러오지 못했습니다.");
    expect(screen.getByRole("region", { name: "Jira" })).toBeInTheDocument();
    expect(calls.dashboard).toBe(1);
  });

  it("forces a dashboard refetch every 10 minutes even when times are the same", async () => {
    const calls = await startPolling(() => scene());
    await tick(600_000);
    await vi.waitFor(() => expect(calls.dashboard).toBeGreaterThanOrEqual(2));
  });

  it("does not poll while the tab is hidden", async () => {
    const calls = await startPolling(() => scene());
    const hidden = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    document.dispatchEvent(new Event("visibilitychange"));
    const before = calls.status;
    await tick(60_000);
    expect(calls.status).toBe(before);
    hidden.mockRestore();
  });
});
