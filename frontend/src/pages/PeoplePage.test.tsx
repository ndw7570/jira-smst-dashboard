import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { http } from "msw";
import { RouterProvider, createMemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { refreshKey } from "../api/client";
import type { R } from "../api/types";
import { routes } from "../router";
import { ok, server } from "../test/server";
import { setViewport } from "../test/viewport";

const golden: R = JSON.parse(
  readFileSync(resolve(import.meta.dirname, "../../../backend/usage/tests/golden/expected.json"), "utf8"),
);

const healthy = { at: golden.now - 60_000, error: null, stale: null, last_run: null };
const site = { jira: "interx-jira", smartsheet: "INTERX 플랜" };

function serve(body: Record<string, unknown> = {}) {
  server.use(
    http.get("*/api/usage/dashboard/", () => ok({ R: golden, J: healthy, S: healthy, site, ...body })),
    http.get("*/api/usage/status/", () => ok({ J: healthy, S: healthy })),
  );
}

async function renderPeople(url = "/people", width = 1440, loaded = true) {
  setViewport(width);
  sessionStorage.setItem(refreshKey, "r0");
  const router = createMemoryRouter(routes, { initialEntries: [url] });
  const view = render(
    <QueryClientProvider client={new QueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  await screen.findByRole("heading", { name: "사람별 현황" });
  if (loaded) await screen.findByRole("table");
  return { router, ...view };
}

const names = (container: HTMLElement) =>
  [...container.querySelectorAll("tbody [data-person]")].map((row) => row.getAttribute("data-person"));

const noJiraLicense = ["김민지", "오세훈", "윤서연", "이영희", "이준호", "이준호", "한지민"];

describe("PeoplePage", () => {
  it("lists filters in the order 전체 · 미사용 · 주의 · 활성 with overlapping counts", async () => {
    serve();
    await renderPeople();
    const group = screen.getByRole("group", { name: "상태 필터" });
    const labels = within(group)
      .getAllByRole("button")
      .map((b) => b.textContent);
    expect(labels.slice(0, 4)).toEqual(["전체 15", "미사용 4", "주의 4", "활성 7"]);
  });

  it("shows the legend, name plus email prefix, last activity with 오늘/N일 전 and 30일 이상", async () => {
    serve();
    const { container } = await renderPeople();
    expect(screen.getByRole("list", { name: "범례" })).toHaveTextContent("●활성▲주의○미사용");
    const hong = container.querySelector('[data-person="홍길동"]') as HTMLElement;
    expect(hong).toHaveTextContent("hong.gildong");
    expect(hong).not.toHaveTextContent("@example.com");
    expect(hong).toHaveTextContent("2027-01-14");
    expect(hong).toHaveTextContent("1일 전");
    const choi = container.querySelector('[data-person="최지우"]') as HTMLElement;
    expect(choi).toHaveTextContent("30일 이상");
  });

  it("places the name column between Jira and Smartsheet on desktop", async () => {
    serve();
    const { container } = await renderPeople();
    const heads = [...container.querySelectorAll("thead tr:last-child th")].map((th) => th.textContent);
    expect(heads.join("|")).toMatch(/참여 스페이스.*마지막 활동.*상태.*이름.*상태.*마지막 활동.*참여 시트/);
  });

  it("shows 라이선스 미보유 for a missing tool", async () => {
    serve();
    const { container } = await renderPeople();
    const kim = container.querySelector('[data-person="김철수"]') as HTMLElement;
    expect(within(kim).getByText("라이선스 미보유")).toBeInTheDocument();
  });

  it("cycles one-column sort asc, desc, off and puts empty values last either way", async () => {
    serve();
    const user = userEvent.setup();
    const { container, router } = await renderPeople();
    const initial = names(container);
    const head = () => screen.getAllByRole("columnheader", { name: /마지막 활동/ })[0]!;
    const press = () => user.click(within(head()).getByRole("button"));

    await press();
    expect(head()).toHaveAttribute("aria-sort", "ascending");
    const asc = names(container);
    expect(asc[0]).toBe("최지우");
    expect(asc.slice(-7).sort()).toEqual([...noJiraLicense].sort());
    expect(decodeURIComponent(router.state.location.search)).toBe("?sort=jlast:asc");

    await press();
    expect(head()).toHaveAttribute("aria-sort", "descending");
    const desc = names(container);
    expect(desc[0]).not.toBe("최지우");
    expect(desc.slice(-7).sort()).toEqual([...noJiraLicense].sort());
    expect(decodeURIComponent(router.state.location.search)).toBe("?sort=jlast:desc");

    await press();
    expect(head()).toHaveAttribute("aria-sort", "none");
    expect(names(container)).toEqual(initial);
    expect(router.state.location.search).toBe("");
  });

  it("sorts only one column at a time and resets with 정렬 초기화", async () => {
    serve();
    const user = userEvent.setup();
    const { container, router } = await renderPeople();
    expect(screen.queryByRole("button", { name: "정렬 초기화" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /이름/ }));
    await user.click(screen.getAllByRole("button", { name: /^상태/ })[0]!);
    expect(container.querySelectorAll('[aria-sort="ascending"],[aria-sort="descending"]')).toHaveLength(1);
    await user.click(screen.getByRole("button", { name: "정렬 초기화" }));
    expect(router.state.location.search).toBe("");
    expect(container.querySelectorAll('[aria-sort="ascending"],[aria-sort="descending"]')).toHaveLength(0);
  });

  it("filters by name or email prefix and shows 해당 인원 없음 for an empty result", async () => {
    serve();
    const user = userEvent.setup();
    const { container, router } = await renderPeople();
    await user.type(screen.getByRole("searchbox", { name: "이름 또는 이메일 검색" }), "kang");
    expect(names(container)).toEqual(["강민호"]);
    expect(router.state.location.search).toBe("?q=kang");
    await user.type(screen.getByRole("searchbox"), "zzz");
    expect(screen.getByText("해당 인원 없음")).toBeInTheDocument();
    expect(names(container)).toEqual([]);
  });

  it("writes the filter to the URL and restores filter, search and sort from it", async () => {
    serve();
    const user = userEvent.setup();
    const first = await renderPeople();
    await user.click(screen.getByRole("button", { name: /^주의/ }));
    expect(first.router.state.location.search).toBe("?f=low");
    first.unmount();

    const { container } = await renderPeople("/people?f=act&q=%EC%9D%B4&sort=name:desc");
    expect(screen.getByRole("button", { name: /^활성/ })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("searchbox")).toHaveValue("이");
    expect(names(container)).toEqual(["이영희"]);
    expect(screen.getByRole("button", { name: /이름/ }).closest("th")).toHaveAttribute("aria-sort", "descending");
  });

  it("falls back to defaults for an unknown filter or sort in the URL", async () => {
    serve();
    const { container } = await renderPeople("/people?f=bogus&sort=zzz");
    expect(screen.getByRole("button", { name: /^전체/ })).toHaveAttribute("aria-pressed", "true");
    expect(names(container)).toHaveLength(15);
  });

  it("expands a row with keyboard, shows details, and keeps expansion out of the URL", async () => {
    serve();
    const user = userEvent.setup();
    const { container, router } = await renderPeople();
    const row = container.querySelector('[data-person="홍길동"]') as HTMLElement;
    const toggle = within(row).getByRole("button", { name: /홍길동/ });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(row).not.toHaveAttribute("aria-expanded");
    toggle.focus();
    await user.keyboard("{Enter}");
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("Jira 참여 스페이스")).toBeInTheDocument();
    expect(screen.getByText("Smartsheet 참여 시트")).toBeInTheDocument();
    expect(screen.getAllByText(/담당 \d/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/수정 \d+행/).length).toBeGreaterThan(0);
    expect(router.state.location.search).toBe("");
    await user.keyboard(" ");
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(row).not.toHaveAttribute("aria-expanded");
  });

  it("shows the empty-activity texts in the details", async () => {
    serve();
    const user = userEvent.setup();
    const { container } = await renderPeople();
    await user.click(container.querySelector('[data-person="최지우"] button') as HTMLElement);
    expect(screen.getByText("최근 30일 담당 · 등록 작업 미발생")).toBeInTheDocument();
    expect(screen.getByText("최근 30일 수정 미발생")).toBeInTheDocument();
  });

  it("toggles 참여 프로젝트 모두 펼치기 / 모두 접기", async () => {
    serve();
    const user = userEvent.setup();
    const { container } = await renderPeople();
    await user.click(screen.getByRole("button", { name: "참여 프로젝트 모두 펼치기" }));
    expect(container.querySelectorAll('tbody [data-person] [aria-expanded="true"]')).toHaveLength(15);
    await user.click(screen.getByRole("button", { name: "참여 프로젝트 모두 접기" }));
    expect(container.querySelectorAll('tbody [data-person] [aria-expanded="true"]')).toHaveLength(0);
    expect(screen.getByRole("button", { name: "참여 프로젝트 모두 펼치기" })).toBeInTheDocument();
  });

  it("opens details as a bottom sheet on mobile, traps focus and closes with Esc", async () => {
    serve();
    const user = userEvent.setup();
    const { container } = await renderPeople("/people", 375);
    const row = container.querySelector('[data-person="홍길동"]') as HTMLElement;
    const toggle = within(row).getByRole("button", { name: /홍길동/ });
    toggle.focus();
    await user.keyboard("{Enter}");
    const dialog = screen.getByRole("dialog", { name: /홍길동/ });
    expect(within(dialog).getByText("Jira 참여 스페이스")).toBeInTheDocument();
    expect(dialog).toContainElement(document.activeElement as HTMLElement);
    await user.tab();
    await user.tab();
    await user.tab();
    expect(dialog).toContainElement(document.activeElement as HTMLElement);
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(toggle).toHaveFocus();
  });

  it("restores filter, search and sort from the spec URL form", async () => {
    serve();
    await renderPeople("/people?f=none&q=%EA%B9%80&sort=jst:asc");
    expect(screen.getByRole("button", { name: /^미사용/ })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("searchbox")).toHaveValue("김");
    expect(screen.getAllByRole("columnheader", { name: /상태/ })[0]).toHaveAttribute("aria-sort", "ascending");
  });

  it("uses the label alone for the expand-all toggle, not aria-pressed", async () => {
    serve();
    await renderPeople();
    expect(screen.getByRole("button", { name: "참여 프로젝트 모두 펼치기" })).not.toHaveAttribute("aria-pressed");
  });

  it("keeps focus and Esc inside the sheet after clicking non-focusable sheet text, and makes the page inert", async () => {
    serve();
    const user = userEvent.setup();
    const { container } = await renderPeople("/people", 375);
    await user.click(within(container.querySelector('[data-person="홍길동"]') as HTMLElement).getByRole("button", { name: /홍길동/ }));
    const dialog = screen.getByRole("dialog", { name: /홍길동/ });
    expect(container).toHaveAttribute("inert");
    await user.click(within(dialog).getByText("Jira 참여 스페이스"));
    await user.tab();
    expect(dialog).toContainElement(document.activeElement as HTMLElement);
    await user.tab({ shift: true });
    expect(dialog).toContainElement(document.activeElement as HTMLElement);
    await user.click(within(dialog).getByText("Jira 참여 스페이스"));
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(container).not.toHaveAttribute("inert");
  });

  it("shows 두 도구 모두 조회 실패 when both tools failed", async () => {
    serve({ J: { ...healthy, error: "x" }, S: { ...healthy, error: "y" } });
    await renderPeople("/people", 1440, false);
    expect(await screen.findByText(/두 도구 모두 조회 실패/)).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });
});
