import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http } from "msw";
import { describe, expect, it, vi } from "vitest";
import type { LoginRow, LoginSummary } from "../api/logins";
import { serveDashboard } from "../test/fixtures/dashboard";
import { renderApp } from "../test/renderApp";
import { fail, ok, operator, server } from "../test/server";

const PATH = "/?from=2026-12-01&to=2026-12-10";
const AT = Date.UTC(2026, 11, 17, 4, 5);

const asTier = (tier: string) => server.use(http.get("*/users/me/", () => ok({ ...operator, tier })));

const summary: LoginSummary = {
  ok: [
    { at: AT, login_id: "synth-kim", name: "김○수", ip: "192.0.2.10", role: "admin", method: "password", device: "Chrome, Windows", temp_password: true },
    { at: AT - 60_000, login_id: "synth.lee@corp.example", name: null, ip: "192.0.2.11", role: "operator", method: "google", device: "Safari, macOS", temp_password: false },
  ],
  fail: [
    { login_id: "ab***", known: false, streak: 4, last_fail: AT - 120_000, last_ok: null },
    { login_id: "synth-kim", known: true, streak: 1, last_fail: AT - 180_000, last_ok: AT - 240_000 },
  ],
  today: { ok: 12, fail: 2 },
  keep_days: 365,
};

function row(index: number, loginId: string, result: "ok" | "fail" = "ok"): LoginRow {
  return {
    at: AT - index * 60_000,
    login_id: loginId,
    name: null,
    ip: "192.0.2.20",
    role: result === "ok" ? "operator" : null,
    method: "password",
    device: "Chrome, Windows",
    temp_password: false,
    known: true,
    result,
    fail_reason: result === "ok" ? null : "bad_password",
    user_agent: "Mozilla/5.0 synthetic",
  };
}

function serveLogins() {
  const lists: URL[] = [];
  server.use(
    http.get("*/api/auth/logins/summary/", () => ok(summary)),
    http.get("*/api/auth/logins/", ({ request }) => {
      const url = new URL(request.url);
      lists.push(url);
      const page = Number(url.searchParams.get("page"));
      const id = url.searchParams.get("login_id");
      const all = Array.from({ length: 25 }, (_, index) => row(index, index % 2 === 0 ? "synth-kim" : "synth-park"));
      const found = id === null ? all : all.filter((item) => item.login_id === id);
      const rows = found.slice((page - 1) * 20, page * 20);
      return ok({ rows, page, has_more: found.length > page * 20, keep_days: 365 });
    }),
  );
  return lists;
}

const section = () => screen.findByRole("region", { name: "로그인 기록" });

describe("overview login section [f5-2차-4]", () => {
  it("shows the two cards with today's counts for an admin", async () => {
    asTier("admin");
    serveDashboard();
    serveLogins();
    renderApp(PATH);
    const area = await section();
    await waitFor(() => expect(area).toHaveTextContent("오늘 성공 12, 실패 2"));
    const okTable = within(area).getByRole("table", { name: "최근 로그인" });
    const first = within(okTable).getAllByRole("row")[1];
    expect(first).toHaveTextContent("synth-kim");
    expect(first).toHaveTextContent("김○수");
    expect(first).toHaveTextContent("192.0.2.10");
    expect(first).toHaveTextContent("관리자");
    expect(within(first).getByRole("img", { name: "비밀번호" })).toBeInTheDocument();
    expect(within(first).getByRole("img", { name: "임시 비밀번호" })).toBeInTheDocument();
    expect(within(okTable).getAllByRole("row")[2]).toHaveTextContent("-");
    const failTable = within(area).getByRole("table", { name: "로그인 실패" });
    const ghost = within(failTable).getAllByRole("row")[1];
    expect(ghost).toHaveTextContent("없는 ID ab***");
    expect(within(ghost).getAllByRole("cell")[1]).toHaveClass("text-bad-ink");
    expect(within(within(failTable).getAllByRole("row")[2]).getAllByRole("cell")[1]).not.toHaveClass("text-bad-ink");
  });

  it("puts the collect strip last, right under the login records [f5-2차-13]", async () => {
    asTier("admin");
    serveDashboard();
    serveLogins();
    renderApp(PATH);
    const area = await section();
    const strip = await screen.findByRole("region", { name: "수집 상태" });
    const overview = area.parentElement as HTMLElement;
    expect(strip.parentElement).toBe(overview);
    expect(overview.lastElementChild).toBe(strip);
    expect(strip.previousElementSibling).toBe(area);
  });

  it("keeps the collect strip last for an operator without login records [f5-2차-13]", async () => {
    asTier("operator");
    serveDashboard();
    renderApp(PATH);
    const strip = await screen.findByRole("region", { name: "수집 상태" });
    expect((strip.parentElement as HTMLElement).lastElementChild).toBe(strip);
  });

  it("is absent for an operator and never asks for the records", async () => {
    asTier("operator");
    serveDashboard();
    let asked = 0;
    server.use(
      http.get("*/api/auth/logins/summary/", () => {
        asked += 1;
        return fail(403, "PERMISSION_DENIED");
      }),
    );
    renderApp(PATH);
    await screen.findByRole("region", { name: "수집 상태" });
    expect(screen.queryByRole("region", { name: "로그인 기록" })).toBeNull();
    expect(asked).toBe(0);
  });

  it("is on the system admin view too", async () => {
    asTier("master");
    serveDashboard();
    serveLogins();
    renderApp(PATH);
    expect(await section()).toBeInTheDocument();
  });
});

describe("login panel [f5-2차-5]", () => {
  async function openAll(name: "최근 로그인" | "로그인 실패") {
    asTier("admin");
    serveDashboard();
    const lists = serveLogins();
    renderApp(PATH);
    const area = await section();
    const card = (await within(area).findByRole("table", { name })).closest("div.flex") as HTMLElement;
    await userEvent.click(within(card).getByRole("button", { name: "전체 보기" }));
    return { dialog: await screen.findByRole("dialog", { name: "로그인 기록" }), lists };
  }

  it("lists 20 rows, loads more, shows the keep days and has no download", async () => {
    const { dialog, lists } = await openAll("최근 로그인");
    expect(within(dialog).getByText("보관 365일")).toBeInTheDocument();
    const table = await within(dialog).findByRole("table", { name: "로그인 기록 목록" });
    expect(within(table).getAllByRole("row")).toHaveLength(21);
    expect(lists[0].searchParams.get("result")).toBe("ok");
    await userEvent.click(within(dialog).getByRole("button", { name: "더 보기" }));
    await waitFor(() => expect(within(table).getAllByRole("row")).toHaveLength(26));
    expect(within(dialog).queryByRole("button", { name: "더 보기" })).toBeNull();
    expect(within(dialog).queryByRole("button", { name: /내려받기|CSV|다운로드/ })).toBeNull();
    expect(within(dialog).queryByRole("link")).toBeNull();
  });

  it("keeps only the typed ID after filtering", async () => {
    const { dialog, lists } = await openAll("최근 로그인");
    await within(dialog).findByRole("table", { name: "로그인 기록 목록" });
    await userEvent.type(within(dialog).getByRole("searchbox"), "synth-park");
    await userEvent.click(within(dialog).getByRole("button", { name: "거르기" }));
    await waitFor(() => expect(lists[lists.length - 1].searchParams.get("login_id")).toBe("synth-park"));
    const table = within(dialog).getByRole("table", { name: "로그인 기록 목록" });
    await waitFor(() => expect(within(table).getAllByRole("row")).toHaveLength(13));
    for (const item of within(table).getAllByRole("row").slice(1)) expect(item).toHaveTextContent("synth-park");
  });

  it("opens on failures from the failure card and writes the reason in words", async () => {
    asTier("admin");
    serveDashboard();
    server.use(
      http.get("*/api/auth/logins/summary/", () => ok(summary)),
      http.get("*/api/auth/logins/", ({ request }) => {
        expect(new URL(request.url).searchParams.get("result")).toBe("fail");
        return ok({ rows: [row(0, "synth-kim", "fail"), { ...row(1, "zz***", "fail"), known: false, fail_reason: "no_user" }], page: 1, has_more: false, keep_days: 30 });
      }),
    );
    renderApp(PATH);
    const area = await section();
    const failTable = await within(area).findByRole("table", { name: "로그인 실패" });
    await userEvent.click(within(failTable).getAllByRole("row")[1]);
    const dialog = await screen.findByRole("dialog", { name: "로그인 기록" });
    expect(await within(dialog).findByText("실패, 비밀번호 틀림")).toBeInTheDocument();
    expect(within(dialog).getByText("실패, 없는 ID")).toBeInTheDocument();
    expect(within(dialog).getByText("없는 ID zz***")).toBeInTheDocument();
    expect(within(dialog).getByText("보관 30일")).toBeInTheDocument();
  });
});

describe("print view [f5-2차-4, 8]", () => {
  it("leaves the login records out even for an admin", async () => {
    vi.stubGlobal("print", vi.fn());
    asTier("admin");
    serveDashboard();
    let asked = 0;
    server.use(
      http.get("*/api/auth/logins/summary/", () => {
        asked += 1;
        return ok(summary);
      }),
    );
    renderApp(`/print?from=2026-12-01&to=2026-12-10`);
    const root = await screen.findByRole("article", { name: "Jira와 Smartsheet 사용 현황 보고서" });
    expect(root).not.toHaveTextContent("로그인 기록");
    expect(screen.queryByRole("region", { name: "로그인 기록" })).toBeNull();
    expect(asked).toBe(0);
    vi.unstubAllGlobals();
  });
});
