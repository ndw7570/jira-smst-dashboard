import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http } from "msw";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildDashboard, serveDashboard } from "../test/fixtures/dashboard";
import { renderApp } from "../test/renderApp";
import { fail, ok, server } from "../test/server";

const user = () => userEvent.setup();

function setClock(iso: string) {
  vi.setSystemTime(new Date(iso));
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  setClock("2026-12-17T10:00:00+09:00");
});

afterEach(() => {
  vi.useRealTimers();
});

function periodGroup() {
  return screen.getByRole("group", { name: "조회 기간" });
}

async function openPicker() {
  await user().click(await screen.findByRole("button", { name: "기간 선택" }));
  return screen.getByRole("dialog", { name: "기간 선택" });
}

describe("query period", () => {
  it("asks for the last 30 days by default [A4-4]", async () => {
    const requests = serveDashboard();
    renderApp("/activity");
    await waitFor(() => expect(requests).toEqual([{ from: "2026-11-18", to: "2026-12-17" }]));
    expect(within(periodGroup()).getByRole("button", { name: "30일" })).toHaveAttribute("aria-pressed", "true");
  });

  it("opens with the URL period and switches to 30 days with one click [A4-4]", async () => {
    const requests = serveDashboard();
    renderApp("/activity?from=2026-12-01&to=2026-12-10");
    await waitFor(() => expect(requests).toEqual([{ from: "2026-12-01", to: "2026-12-10" }]));
    expect(screen.getByRole("button", { name: "기간 선택" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "30일" })).toHaveAttribute("aria-pressed", "false");
    expect(periodGroup()).toHaveTextContent("12.01 - 12.10");

    await user().click(screen.getByRole("button", { name: "30일" }));

    await waitFor(() => expect(requests.at(-1)).toEqual({ from: "2026-11-18", to: "2026-12-17" }));
    expect(screen.getByRole("button", { name: "30일" })).toHaveAttribute("aria-pressed", "true");
  });

  it("asks for seven days ending today", async () => {
    const requests = serveDashboard();
    renderApp("/activity");
    await user().click(await screen.findByRole("button", { name: "7일" }));
    await waitFor(() => expect(requests.at(-1)).toEqual({ from: "2026-12-11", to: "2026-12-17" }));
  });

  it("keeps the period when moving between tabs [A4-4]", async () => {
    serveDashboard();
    const router = renderApp("/activity?from=2026-12-01&to=2026-12-10");
    await user().click(await screen.findByRole("link", { name: "이용자별 현황" }));
    expect(router.state.location.pathname).toBe("/people");
    expect(new URLSearchParams(router.state.location.search).get("from")).toBe("2026-12-01");
    expect(new URLSearchParams(router.state.location.search).get("to")).toBe("2026-12-10");
    expect(periodGroup()).toHaveTextContent("12.01 - 12.10");
  });

  it("hides the period on the criteria and accounts screens", async () => {
    serveDashboard();
    renderApp("/criteria?from=2026-12-01&to=2026-12-10");
    await screen.findByRole("heading", { name: "판단 기준" });
    expect(screen.queryByRole("group", { name: "조회 기간" })).not.toBeInTheDocument();
  });

  it("does not let the calendar pick tomorrow [A4-4]", async () => {
    serveDashboard();
    renderApp("/activity");
    const dialog = await openPicker();
    const tomorrow = dialog.querySelector('[data-day="2026-12-18"] button');
    const today = dialog.querySelector('[data-day="2026-12-17"] button');
    expect(tomorrow).toBeDisabled();
    expect(today).toBeEnabled();
  });

  it("fills both inputs from two calendar clicks", async () => {
    const requests = serveDashboard();
    renderApp("/activity");
    const dialog = await openPicker();
    await user().click(dialog.querySelector('[data-day="2026-12-03"] button') as HTMLElement);
    await user().click(dialog.querySelector('[data-day="2026-12-09"] button') as HTMLElement);
    expect(within(dialog).getByLabelText("시작일")).toHaveValue("2026-12-03");
    expect(within(dialog).getByLabelText("종료일")).toHaveValue("2026-12-09");
    await user().click(within(dialog).getByRole("button", { name: "적용" }));
    await waitFor(() => expect(requests.at(-1)).toEqual({ from: "2026-12-03", to: "2026-12-09" }));
    expect(screen.queryByRole("dialog", { name: "기간 선택" })).not.toBeInTheDocument();
  });

  it("goes to this month and picks today as the start with 오늘 [f5-15]", async () => {
    serveDashboard();
    renderApp("/activity?from=2026-10-01&to=2026-10-10");
    const dialog = await openPicker();
    expect(dialog.querySelector('[data-day="2026-10-10"]')).not.toBeNull();
    expect(dialog.querySelector('[data-day="2026-12-17"]')).toBeNull();
    await user().click(within(dialog).getByRole("button", { name: "오늘" }));
    const today = dialog.querySelector('[data-day="2026-12-17"]');
    expect(today).not.toBeNull();
    expect(today).toHaveAttribute("aria-selected", "true");
    expect(dialog.querySelector('[data-day="2026-10-10"]')).toBeNull();
    expect(within(dialog).getByLabelText("시작일")).toHaveValue("2026-12-17");
    expect(within(dialog).getByLabelText("종료일")).toHaveValue("");
  });

  it("picks today as the end with 오늘 when the start is already chosen [f5-15]", async () => {
    const requests = serveDashboard();
    renderApp("/activity?from=2026-10-01&to=2026-10-10");
    const dialog = await openPicker();
    await user().click(dialog.querySelector('[data-day="2026-10-03"] button') as HTMLElement);
    expect(within(dialog).getByLabelText("종료일")).toHaveValue("");
    await user().click(within(dialog).getByRole("button", { name: "오늘" }));
    expect(within(dialog).getByLabelText("시작일")).toHaveValue("2026-10-03");
    expect(within(dialog).getByLabelText("종료일")).toHaveValue("2026-12-17");
    expect(dialog.querySelector('[data-day="2026-12-17"]')).not.toBeNull();
    await user().click(within(dialog).getByRole("button", { name: "적용" }));
    await waitFor(() => expect(requests.at(-1)).toEqual({ from: "2026-10-03", to: "2026-12-17" }));
  });

  it("blocks a 366-day range and sends nothing [A4-4]", async () => {
    const requests = serveDashboard();
    renderApp("/activity");
    await waitFor(() => expect(requests).toHaveLength(1));
    const dialog = await openPicker();
    const start = within(dialog).getByLabelText("시작일");
    await user().clear(start);
    await user().type(start, "2025-12-17");
    const end = within(dialog).getByLabelText("종료일");
    await user().clear(end);
    await user().type(end, "2026-12-17");
    expect(within(dialog).getByRole("button", { name: "적용" })).toBeDisabled();
    expect(dialog).toHaveTextContent("최대 365일");
    await user().keyboard("{Enter}");
    expect(requests).toHaveLength(1);
  });

  it("uses max_days from the response", async () => {
    serveDashboard((period) => buildDashboard(period, { max_days: 31 }));
    renderApp("/activity");
    await screen.findByRole("button", { name: "새로고침" });
    await waitFor(() => expect(screen.getByRole("button", { name: "새로고침" })).toBeEnabled());
    const dialog = await openPicker();
    const start = within(dialog).getByLabelText("시작일");
    await user().clear(start);
    await user().type(start, "2026-11-01");
    expect(dialog).toHaveTextContent("최대 31일");
  });

  it("cancels with Esc and keeps the period", async () => {
    const requests = serveDashboard();
    const router = renderApp("/activity?from=2026-12-01&to=2026-12-10");
    const dialog = await openPicker();
    const start = within(dialog).getByLabelText("시작일");
    await user().clear(start);
    await user().type(start, "2026-12-05");
    await user().keyboard("{Escape}");
    expect(screen.queryByRole("dialog", { name: "기간 선택" })).not.toBeInTheDocument();
    expect(router.state.location.search).toBe("?from=2026-12-01&to=2026-12-10");
    expect(requests.every((asked) => asked.from === "2026-12-01")).toBe(true);
    expect(screen.getByRole("button", { name: "기간 선택" })).toHaveFocus();
  });

  it("cancels with a click outside", async () => {
    serveDashboard();
    renderApp("/");
    await openPicker();
    await user().click(screen.getByRole("heading", { name: "개요" }));
    expect(screen.queryByRole("dialog", { name: "기간 선택" })).not.toBeInTheDocument();
  });

  it("applies with the keyboard only through the two inputs", async () => {
    const requests = serveDashboard();
    renderApp("/activity");
    const trigger = await screen.findByRole("button", { name: "기간 선택" });
    trigger.focus();
    await user().keyboard("{Enter}");
    const dialog = screen.getByRole("dialog", { name: "기간 선택" });
    expect(within(dialog).getByLabelText("시작일")).toHaveFocus();
    await user().keyboard("{Control>}a{/Control}2026-12-02{Tab}{Control>}a{/Control}2026-12-08{Enter}");
    await waitFor(() => expect(requests.at(-1)).toEqual({ from: "2026-12-02", to: "2026-12-08" }));
    expect(screen.queryByRole("dialog", { name: "기간 선택" })).not.toBeInTheDocument();
  });

  it("shows the server message for a bad URL period and goes back to 30 days", async () => {
    const requests: string[] = [];
    server.use(
      http.get("*/api/usage/dashboard/", ({ request }) => {
        const params = new URL(request.url).searchParams;
        requests.push(`${params.get("from")}~${params.get("to")}`);
        if (params.get("from")! > params.get("to")!) return fail(400, "INVALID_PERIOD", "시작일이 종료일보다 늦습니다");
        return ok(buildDashboard({ from: params.get("from")!, to: params.get("to")! }));
      }),
    );
    const router = renderApp("/activity?from=2026-12-10&to=2026-12-01");
    expect(await screen.findByText("시작일이 종료일보다 늦습니다")).toBeInTheDocument();

    await user().click(screen.getByRole("button", { name: "최근 30일로" }));

    await waitFor(() => expect(requests.at(-1)).toBe("2026-11-18~2026-12-17"));
    expect(router.state.location.search).toBe("?from=2026-11-18&to=2026-12-17");
    await waitFor(() => expect(screen.queryByText("시작일이 종료일보다 늦습니다")).not.toBeInTheDocument());
  });

  it("moves a 30-day period to the new today on the next refresh after midnight", async () => {
    const requests = serveDashboard();
    renderApp("/activity?from=2026-11-18&to=2026-12-17");
    const refresh = await screen.findByRole("button", { name: "새로고침" });
    await waitFor(() => expect(refresh).toBeEnabled());

    setClock("2026-12-18T00:05:00+09:00");
    await user().click(refresh);

    await waitFor(() => expect(requests.at(-1)).toEqual({ from: "2026-11-19", to: "2026-12-18" }));
    expect(screen.getByRole("button", { name: "30일" })).toHaveAttribute("aria-pressed", "true");
  });

  it("keeps a chosen range after midnight", async () => {
    const requests = serveDashboard();
    renderApp("/activity?from=2026-12-01&to=2026-12-10");
    const refresh = await screen.findByRole("button", { name: "새로고침" });
    await waitFor(() => expect(refresh).toBeEnabled());

    setClock("2026-12-18T00:05:00+09:00");
    await user().click(refresh);

    await waitFor(() => expect(requests.length).toBeGreaterThan(1));
    expect(requests.every((asked) => asked.from === "2026-12-01" && asked.to === "2026-12-10")).toBe(true);
  });
});
