import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http } from "msw";
import { describe, expect, it } from "vitest";
import { presetRange, todayKst } from "./period/period";
import { buildDashboard, serveDashboard } from "./test/fixtures/dashboard";
import { serveTv } from "./test/fixtures/tv";
import { renderApp } from "./test/renderApp";
import { ok, operator, server } from "./test/server";

describe("routes", () => {
  it.each([
    ["/login", "로그인"],
    ["/password", "비밀번호 바꾸기"],
    ["/", "개요"],
    ["/people", "이용자별 현황"],
    ["/projects", "프로젝트 현황"],
    ["/activity", "활용 현황"],
    ["/criteria", "판단 기준"],
  ])("%s renders its title", async (path, title) => {
    renderApp(path);
    expect(await screen.findByRole("heading", { name: title })).toBeInTheDocument();
  });

  it("sends unknown paths to the overview", async () => {
    const router = renderApp("/nowhere");
    expect(await screen.findByRole("heading", { name: "개요" })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/");
  });

  it("keeps login and password outside the app shell", async () => {
    renderApp("/login");
    await screen.findByRole("heading", { name: "로그인" });
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
  });
});

describe("app shell", () => {
  it("shows the top bar with brand, title, status, refresh, PDF, theme and the user [A5-18]", async () => {
    serveDashboard();
    renderApp("/");
    const bar = await screen.findByRole("banner");
    expect(bar).toHaveTextContent("INTERX");
    expect(within(bar).getByRole("heading", { name: "Jira와 Smartsheet 사용 현황" })).toBeInTheDocument();
    expect(within(bar).getByTestId("status-dot")).toBeInTheDocument();
    await waitFor(() => expect(bar).toHaveTextContent("기준 12-17 09:20"));
    expect(within(bar).getByRole("button", { name: "새로고침" })).toBeInTheDocument();
    expect(within(bar).getByRole("button", { name: "보고서 PDF" })).toBeInTheDocument();
    expect(within(bar).getByRole("button", { name: "테마 바꾸기" })).toHaveTextContent("◐");
    expect(await within(bar).findByRole("button", { name: "kim" })).toBeInTheDocument();
  });

  it("shows five tabs to an operator [f5 v0.0.5-1차-3]", async () => {
    renderApp("/");
    const tabs = await screen.findByRole("navigation", { name: "화면" });
    expect(within(tabs).getAllByRole("link").map((link) => link.textContent)).toEqual([
      "개요",
      "활용 현황",
      "프로젝트 현황",
      "이용자별 현황",
      "판단 기준",
    ]);
    expect(within(tabs).getByRole("link", { name: "개요" })).toHaveAttribute("aria-current", "page");
  });

  it("adds 계정 관리 before 판단 기준 for an administrator, keeping the addresses [f5 v0.0.5-1차-3]", async () => {
    server.use(http.get("*/users/me/", () => ok({ ...operator, tier: "admin" })));
    renderApp("/");
    const tabs = await screen.findByRole("navigation", { name: "화면" });
    await within(tabs).findByRole("link", { name: "계정 관리" });
    const links = within(tabs).getAllByRole("link");
    expect(links.map((link) => [link.textContent, link.getAttribute("href")])).toEqual([
      ["개요", "/"],
      ["활용 현황", "/activity"],
      ["프로젝트 현황", "/projects"],
      ["이용자별 현황", "/people"],
      ["계정 관리", "/accounts"],
      ["판단 기준", "/criteria"],
    ]);
  });

  it("navigates with the tabs", async () => {
    const router = renderApp("/");
    await userEvent.click(await screen.findByRole("link", { name: "판단 기준" }));
    expect(router.state.location.pathname).toBe("/criteria");
  });

  it("disables refresh and PDF before the first response", async () => {
    renderApp("/");
    expect(await screen.findByRole("button", { name: "새로고침" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "보고서 PDF" })).toBeDisabled();
  });

  it("toggles the theme and keeps only the chosen value", async () => {
    renderApp("/");
    await userEvent.click(await screen.findByRole("button", { name: "테마 바꾸기" }));
    expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
    expect(localStorage.getItem("ix-theme")).toBe("dark");
  });

  it("puts the buttons and the user menu in the ⋯ menu at 375px [A4-20]", async () => {
    serveDashboard();
    renderApp("/", 375);
    await screen.findByRole("navigation", { name: "화면" });
    expect(screen.queryByRole("button", { name: "새로고침" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "더보기" }));
    expect(screen.getByRole("button", { name: "새로고침" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "보고서 PDF" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "테마 바꾸기" })).toBeInTheDocument();
    expect(await screen.findByText("kim")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "비밀번호 바꾸기" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "로그아웃" })).toBeInTheDocument();
  });

  it("keeps the tabs and the period at 375px", async () => {
    serveDashboard();
    renderApp("/", 375);
    expect(await screen.findByRole("navigation", { name: "화면" })).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "조회 기간" })).toBeInTheDocument();
  });
});

describe("TV button", () => {
  it("shows 「TV」 in the top bar and opens /tv in the same tab", async () => {
    serveDashboard();
    serveTv();
    const router = renderApp("/");
    const bar = await screen.findByRole("banner");
    const link = await within(bar).findByRole("link", { name: "TV" });
    expect(link).not.toHaveAttribute("target");
    await userEvent.click(link);
    expect(router.state.location.pathname).toBe("/tv");
    expect(await screen.findByRole("heading", { name: "이용자 현황" })).toBeInTheDocument();
  });

  it("carries a chosen period to /tv and leaves the default 30 days off the address [f5 v0.0.5-1차-8]", async () => {
    serveDashboard();
    renderApp("/activity?from=2026-12-01&to=2026-12-10");
    const chosen = await within(await screen.findByRole("banner")).findByRole("link", { name: "TV" });
    expect(chosen).toHaveAttribute("href", "/tv?from=2026-12-01&to=2026-12-10");
    cleanup();

    serveDashboard();
    renderApp("/");
    const plain = await within(await screen.findByRole("banner")).findByRole("link", { name: "TV" });
    expect(plain).toHaveAttribute("href", "/tv");
    cleanup();

    serveDashboard();
    const thirty = presetRange(30, todayKst());
    renderApp(`/?from=${thirty.from}&to=${thirty.to}`);
    const preset = await within(await screen.findByRole("banner")).findByRole("link", { name: "TV" });
    expect(preset).toHaveAttribute("href", "/tv");
  });

  it("hides 「TV」 when the dashboard says tv_enabled is false [A2-9]", async () => {
    serveDashboard((period) => buildDashboard(period, { tv_enabled: false }));
    renderApp("/");
    const bar = await screen.findByRole("banner");
    await waitFor(() => expect(bar).toHaveTextContent("기준 12-17 09:20"));
    expect(within(bar).queryByRole("link", { name: "TV" })).not.toBeInTheDocument();
  });
});
