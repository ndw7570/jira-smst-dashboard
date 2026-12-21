import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http } from "msw";
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { buildDashboard, serveDashboard } from "./test/fixtures/dashboard";
import { renderApp } from "./test/renderApp";
import { ok, server } from "./test/server";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
  vi.setSystemTime(new Date("2026-12-17T10:00:00+09:00"));
});

afterEach(() => {
  vi.useRealTimers();
});

function watchOtherRequests() {
  const hits: string[] = [];
  const listener = ({ request }: { request: Request }) => {
    const path = new URL(request.url).pathname;
    if (path !== "/api/usage/dashboard/" && path !== "/users/me/") hits.push(path);
  };
  server.events.on("request:start", listener);
  onTestFinished(() => server.events.removeListener("request:start", listener));
  return hits;
}

describe("refresh only on open, period change or button", () => {
  it("sends no further request after opening a screen even when minutes pass [A4-17 A5-18]", async () => {
    const requests = serveDashboard();
    const otherHits = watchOtherRequests();
    renderApp("/");
    await waitFor(() => expect(requests).toHaveLength(2));

    await act(async () => {
      vi.advanceTimersByTime(11 * 60_000);
    });
    await act(async () => {
      await Promise.resolve();
    });

    expect(requests).toHaveLength(2);
    expect(otherHits).toHaveLength(0);
  });

  it("sends exactly one dashboard request per button click [A4-17 A5-18]", async () => {
    const requests = serveDashboard();
    const otherHits = watchOtherRequests();
    renderApp("/");
    const refresh = await screen.findByRole("button", { name: "새로고침" });
    await waitFor(() => expect(refresh).toBeEnabled());
    await waitFor(() => expect(requests).toHaveLength(2));

    await userEvent.setup({ advanceTimers: vi.advanceTimersByTime }).click(refresh);

    await waitFor(() => expect(requests).toHaveLength(3));
    expect(requests[2]).toEqual(requests[0]);
    await act(async () => {
      vi.advanceTimersByTime(65_000);
    });
    expect(requests).toHaveLength(3);
    expect(otherHits).toHaveLength(0);
  });

  it("shows the progress on the button and keeps the screen while refetching", async () => {
    let release = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let calls = 0;
    server.use(
      http.get("*/api/usage/dashboard/", async ({ request }) => {
        calls += 1;
        if (calls > 1) await gate;
        const params = new URL(request.url).searchParams;
        return ok(buildDashboard({ from: params.get("from") ?? "", to: params.get("to") ?? "" }));
      }),
    );
    renderApp("/?from=2026-11-18&to=2026-12-17");
    const refresh = await screen.findByRole("button", { name: "새로고침" });
    await waitFor(() => expect(refresh).toBeEnabled());

    await userEvent.setup({ advanceTimers: vi.advanceTimersByTime }).click(refresh);

    const busy = await screen.findByRole("button", { name: "새로고침 중" });
    expect(busy).toBeDisabled();
    expect(screen.getByRole("heading", { name: "개요" })).toBeInTheDocument();
    release();
    await waitFor(() => expect(screen.getByRole("button", { name: "새로고침" })).toBeEnabled());
  });
});
