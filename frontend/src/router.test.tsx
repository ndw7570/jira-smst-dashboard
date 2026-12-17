import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { RouterProvider, createMemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { refreshKey } from "./api/client";
import { routes } from "./router";
import { setViewport } from "./test/viewport";

function renderAt(path: string, width = 1440) {
  setViewport(width);
  sessionStorage.setItem(refreshKey, "r0");
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return router;
}

describe("routes", () => {
  it.each([
    ["/login", "로그인"],
    ["/password", "비밀번호 바꾸기"],
    ["/", "개요"],
    ["/people", "사람별 현황"],
    ["/activity", "활용 현황"],
    ["/criteria", "판단 기준 · 데이터 출처"],
    ["/accounts", "계정 관리"],
  ])("%s renders its title", async (path, title) => {
    renderAt(path);
    expect(await screen.findByRole("heading", { name: title })).toBeInTheDocument();
  });

  it("sends unknown paths to the overview", async () => {
    const router = renderAt("/nowhere");
    expect(await screen.findByRole("heading", { name: "개요" })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/");
  });

  it("keeps login and password outside the app shell", async () => {
    renderAt("/login");
    await screen.findByRole("heading", { name: "로그인" });
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
  });
});

describe("app shell layout", () => {
  it("shows the side nav with labels at 1440px", async () => {
    renderAt("/", 1440);
    const nav = await screen.findByRole("navigation", { name: "화면" });
    expect(nav).toHaveTextContent("사람별 현황");
    expect(screen.queryByRole("navigation", { name: "화면 탭" })).not.toBeInTheDocument();
  });

  it.each([1023, 768])("shows the icon bar at %ipx", async (width) => {
    renderAt("/", width);
    const nav = await screen.findByRole("navigation", { name: "화면" });
    expect(nav).toHaveAttribute("data-compact", "true");
    expect(screen.getByRole("link", { name: "사람별 현황" })).toBeInTheDocument();
  });

  it("shows the side nav at exactly 1024px", async () => {
    renderAt("/", 1024);
    expect(await screen.findByRole("navigation", { name: "화면" })).not.toHaveAttribute("data-compact");
  });

  it("shows the bottom tabs with four links at 375px", async () => {
    renderAt("/", 375);
    const tabs = await screen.findByRole("navigation", { name: "화면 탭" });
    expect(tabs.querySelectorAll("a")).toHaveLength(4);
    expect(screen.queryByRole("navigation", { name: "화면" })).not.toBeInTheDocument();
  });

  it("navigates with the nav links", async () => {
    const router = renderAt("/", 1440);
    await userEvent.click(await screen.findByRole("link", { name: "판단 기준" }));
    expect(router.state.location.pathname).toBe("/criteria");
  });

  it("disables refresh and PDF before the first response", async () => {
    renderAt("/", 1440);
    expect(await screen.findByRole("button", { name: "새로고침" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "PDF 저장" })).toBeDisabled();
  });

  it("toggles the theme and keeps only the chosen value", async () => {
    renderAt("/", 1440);
    await userEvent.click(await screen.findByRole("button", { name: "테마 바꾸기" }));
    const chosen = document.documentElement.getAttribute("data-theme");
    expect(chosen).toBe("dark");
    expect(localStorage.getItem("ix-theme")).toBe("dark");
  });

  it("puts the user menu items in the mobile ⋯ menu", async () => {
    renderAt("/", 375);
    await userEvent.click(await screen.findByRole("button", { name: "더보기" }));
    expect(await screen.findByText("kim")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "비밀번호 바꾸기" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "로그아웃" })).toBeInTheDocument();
  });
});
