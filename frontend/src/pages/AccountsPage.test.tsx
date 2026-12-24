import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { RouterProvider, createMemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { refreshKey } from "../api/client";
import { routes } from "../router";
import { fail, ok, operator, server } from "../test/server";
import { setViewport } from "../test/viewport";

const secret = "Zx9-Temp-Pw-77";

interface Row {
  id: number;
  username: string;
  email: string;
  role: string | null;
  is_superuser: boolean;
  tier: string;
  is_active: boolean;
}

const row = (
  id: number,
  username: string,
  tier: string,
  is_active = true,
): Row => ({
  id,
  username,
  email: username,
  role: "viewer",
  is_superuser: tier === "master",
  tier,
  is_active,
});

const admin = {
  ...operator,
  id: 9,
  username: "boss@example.com",
  tier: "admin",
};

function serve(me: typeof operator, accounts: Row[] = []) {
  server.use(
    http.get("*/users/me/", () => ok(me)),
    http.get("*/users/accounts/", () => ok(accounts)),
  );
}

async function open(width = 1440) {
  setViewport(width);
  sessionStorage.setItem(refreshKey, "r0");
  const router = createMemoryRouter(routes, { initialEntries: ["/accounts"] });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return router;
}

const people = [
  row(2, "a@example.com", "user"),
  row(3, "b@example.com", "operator"),
  row(9, "boss@example.com", "admin"),
];

function storedText() {
  return [localStorage, sessionStorage]
    .map((store) =>
      [...Array(store.length).keys()]
        .map((i) => `${store.key(i)}=${store.getItem(store.key(i) as string)}`)
        .join("\n"),
    )
    .join("\n");
}

describe("AccountsPage access", () => {
  it("shows the no-access page to a plain user and no menu entry", async () => {
    serve({ ...operator, tier: "user" });
    await open();
    expect(
      await screen.findByRole("heading", { name: "볼 권한이 없습니다" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "계정 관리" }),
    ).not.toBeInTheDocument();
  });

  it("shows operators a permission notice and no 계정 관리 menu", async () => {
    serve(operator);
    await open();
    expect(
      await screen.findByText("계정 관리는 관리자 이상 등급만 쓸 수 있습니다"),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "계정 관리" }),
    ).not.toBeInTheDocument();
    expect(
      within(screen.getByRole("navigation", { name: "화면" })).queryByText(
        "계정 관리",
      ),
    ).not.toBeInTheDocument();
  });

  it("shows admins the tab", async () => {
    serve(admin, people);
    await open();
    const side = await screen.findByRole("navigation", { name: "화면" });
    expect(within(side).getByText("계정 관리")).toBeInTheDocument();
  });

  it("shows the tab to admins on mobile", async () => {
    serve(admin, people);
    await open(375);
    const tabs = await screen.findByRole("navigation", { name: "화면" });
    expect(await within(tabs).findByText("계정 관리")).toBeInTheDocument();
  });

  it("hides the tab from operators on mobile", async () => {
    serve(operator);
    await open(375);
    const tabs = await screen.findByRole("navigation", { name: "화면" });
    expect(within(tabs).queryByText("계정 관리")).not.toBeInTheDocument();
  });

  it("hides the query period on the accounts screen", async () => {
    serve(admin, people);
    await open();
    await screen.findByRole("heading", { name: "계정 관리" });
    expect(screen.queryByRole("group", { name: "조회 기간" })).not.toBeInTheDocument();
  });
});

describe("AccountsPage list", () => {
  it("lists accounts with tier and state, actions only for lower tiers", async () => {
    serve(admin, people);
    await open();
    await screen.findByRole("heading", { name: "계정 관리" });
    const table = await screen.findByRole("table");
    expect(within(table).getByText("a@example.com")).toBeInTheDocument();
    const first = table.querySelector(
      '[data-account="a@example.com"]',
    ) as HTMLElement;
    expect(first).toHaveTextContent("일반사용자");
    expect(
      screen.getByRole("button", { name: "a@example.com 비밀번호 재발급" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", {
        name: "boss@example.com 비밀번호 재발급",
      }),
    ).not.toBeInTheDocument();
  });

  it("tells the admin to use the company email as the id", async () => {
    serve(admin, people);
    await open();
    expect(
      await screen.findByText(/회사 이메일을 아이디로 넣으세요/),
    ).toBeInTheDocument();
  });

  it("shows the server message when the list fails", async () => {
    server.use(
      http.get("*/users/me/", () => ok(admin)),
      http.get("*/users/accounts/", () =>
        fail(500, "SERVER_ERROR", "서버 오류가 났습니다"),
      ),
    );
    await open();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "서버 오류가 났습니다",
    );
  });
});

describe("AccountsPage create", () => {
  async function create(user: ReturnType<typeof userEvent.setup>) {
    let body: unknown;
    server.use(
      http.post("*/users/accounts/", async ({ request }) => {
        body = await request.json();
        return ok({
          ...row(20, "new@example.com", "user"),
          temp_password: secret,
          temp_password_days: 7,
        });
      }),
    );
    await screen.findByRole("heading", { name: "계정 관리" });
    await user.type(
      screen.getByLabelText("로그인 ID (회사 이메일)"),
      "new@example.com",
    );
    await user.click(screen.getByRole("button", { name: "계정 만들기" }));
    return () => body;
  }

  it("posts login_id with role viewer and shows the temp password once", async () => {
    serve(admin, people);
    const user = userEvent.setup({ delay: null });
    await open();
    const sent = await create(user);
    const dialog = await screen.findByRole("dialog", { name: "임시 비밀번호" });
    expect(sent()).toEqual({ login_id: "new@example.com", role: "viewer" });
    expect(within(dialog).getByText(secret)).toBeInTheDocument();
    expect(dialog).toHaveTextContent("닫으면 다시 볼 수 없음");
    expect(dialog).toHaveTextContent("7일");
  });

  it("copies the password and leaves no trace in the DOM or storage after closing", async () => {
    serve(admin, people);
    const user = userEvent.setup({ delay: null });
    const write = vi.spyOn(navigator.clipboard, "writeText");
    await open();
    await create(user);
    const dialog = await screen.findByRole("dialog", { name: "임시 비밀번호" });
    await user.click(within(dialog).getByRole("button", { name: "복사" }));
    expect(write).toHaveBeenCalledWith(secret);
    expect(storedText()).not.toContain(secret);
    await user.click(within(dialog).getByRole("button", { name: "닫기" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(document.documentElement.outerHTML).not.toContain(secret);
    expect(storedText()).not.toContain(secret);
  });

  it("does not close on Escape so the password is not lost by accident", async () => {
    serve(admin, people);
    const user = userEvent.setup({ delay: null });
    await open();
    await create(user);
    await screen.findByRole("dialog", { name: "임시 비밀번호" });
    await user.keyboard("{Escape}");
    expect(
      screen.getByRole("dialog", { name: "임시 비밀번호" }),
    ).toBeInTheDocument();
  });

  it("shows the server message when creation fails and shows no dialog", async () => {
    serve(admin, people);
    server.use(
      http.post("*/users/accounts/", () =>
        fail(400, "VALIDATION_FAILED", "이미 있는 로그인 ID 입니다."),
      ),
    );
    const user = userEvent.setup({ delay: null });
    await open();
    await screen.findByRole("heading", { name: "계정 관리" });
    await user.type(
      screen.getByLabelText("로그인 ID (회사 이메일)"),
      "a@example.com",
    );
    await user.click(screen.getByRole("button", { name: "계정 만들기" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "이미 있는 로그인 ID 입니다.",
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});

describe("AccountsPage actions", () => {
  it("reissues a password with an empty POST and shows it once", async () => {
    serve(admin, people);
    let hit: { method: string; text: string } | null = null;
    server.use(
      http.post("*/users/accounts/2/password/reset/", async ({ request }) => {
        hit = { method: request.method, text: await request.text() };
        return ok({
          username: "a@example.com",
          temp_password: secret,
          temp_password_days: 7,
        });
      }),
    );
    const user = userEvent.setup({ delay: null });
    await open();
    await user.click(
      await screen.findByRole("button", {
        name: "a@example.com 비밀번호 재발급",
      }),
    );
    const dialog = await screen.findByRole("dialog", { name: "임시 비밀번호" });
    expect(hit).toEqual({ method: "POST", text: "" });
    expect(within(dialog).getByText(secret)).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "닫기" }));
    expect(document.documentElement.outerHTML).not.toContain(secret);
  });

  it("lets an admin give user, operator and admin and PATCHes {tier} [f5 /accounts, 2026-12-24]", async () => {
    serve(admin, people);
    let seen: { method: string; body: unknown } | null = null;
    server.use(
      http.patch("*/users/accounts/2/tier/", async ({ request }) => {
        seen = { method: request.method, body: await request.json() };
        return ok(row(2, "a@example.com", "operator"));
      }),
    );
    const user = userEvent.setup({ delay: null });
    await open();
    const select = await screen.findByLabelText("a@example.com 등급");
    expect([...select.querySelectorAll("option")].map((o) => o.value)).toEqual([
      "operator",
      "admin",
    ]);
    await user.click(
      screen.getByRole("button", { name: "a@example.com 등급 변경" }),
    );
    await vi.waitFor(() =>
      expect(seen).toEqual({ method: "PATCH", body: { tier: "operator" } }),
    );
  });

  it("lets an admin change and lock another admin but not reissue the password, and leaves a system admin alone [2026-12-24]", async () => {
    serve(admin, [...people, row(4, "peer@example.com", "admin"), row(5, "root@example.com", "master")]);
    await open();
    const select = await screen.findByLabelText("peer@example.com 등급");
    expect([...select.querySelectorAll("option")].map((o) => o.value)).toEqual(["user", "operator"]);
    expect(screen.getByRole("button", { name: "peer@example.com 잠금" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "peer@example.com 비밀번호 재발급" })).not.toBeInTheDocument();
    const root = document.querySelector('[data-account="root@example.com"]') as HTMLElement;
    expect(within(root).queryAllByRole("button")).toHaveLength(0);
    expect(within(root).queryByRole("combobox")).toBeNull();
  });

  it("shows the server message when a tier change is refused", async () => {
    serve(admin, people);
    server.use(
      http.patch("*/users/accounts/2/tier/", () =>
        fail(409, "STATE_CONFLICT", "이미 그 권한입니다."),
      ),
    );
    const user = userEvent.setup({ delay: null });
    await open();
    await user.click(
      await screen.findByRole("button", { name: "a@example.com 등급 변경" }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "이미 그 권한입니다.",
    );
  });

  it("asks for a non-blank reason before locking and PATCHes {is_active, reason}", async () => {
    serve(admin, people);
    let seen: unknown = null;
    server.use(
      http.patch("*/users/accounts/2/active/", async ({ request }) => {
        seen = await request.json();
        return ok(row(2, "a@example.com", "user", false));
      }),
    );
    const user = userEvent.setup({ delay: null });
    await open();
    await user.click(
      await screen.findByRole("button", { name: "a@example.com 잠금" }),
    );
    const dialog = await screen.findByRole("dialog", { name: "계정 잠금" });
    const submit = within(dialog).getByRole("button", { name: "잠그기" });
    expect(submit).toBeDisabled();
    await user.type(within(dialog).getByLabelText("사유"), "   ");
    expect(submit).toBeDisabled();
    await user.type(within(dialog).getByLabelText("사유"), "퇴사");
    await user.click(submit);
    await vi.waitFor(() =>
      expect(seen).toEqual({ is_active: false, reason: "퇴사" }),
    );
    await vi.waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
  });

  it("unlocks a locked account with a reason", async () => {
    serve(admin, [row(2, "a@example.com", "user", false)]);
    let seen: unknown = null;
    server.use(
      http.patch("*/users/accounts/2/active/", async ({ request }) => {
        seen = await request.json();
        return ok(row(2, "a@example.com", "user", true));
      }),
    );
    const user = userEvent.setup({ delay: null });
    await open();
    await user.click(
      await screen.findByRole("button", { name: "a@example.com 열기" }),
    );
    const dialog = await screen.findByRole("dialog", { name: "계정 열기" });
    await user.type(within(dialog).getByLabelText("사유"), "복직");
    await user.click(within(dialog).getByRole("button", { name: "열기" }));
    await vi.waitFor(() =>
      expect(seen).toEqual({ is_active: true, reason: "복직" }),
    );
  });

  it("keeps the dialog open and shows the server message when locking fails", async () => {
    serve(admin, people);
    server.use(
      http.patch("*/users/accounts/2/active/", () =>
        HttpResponse.json(
          {
            success: false,
            code: "STATE_CONFLICT",
            code_no: 40901,
            message: "이미 그 상태입니다.",
            errors: [],
          },
          { status: 409 },
        ),
      ),
    );
    const user = userEvent.setup({ delay: null });
    await open();
    await user.click(
      await screen.findByRole("button", { name: "a@example.com 잠금" }),
    );
    const dialog = await screen.findByRole("dialog", { name: "계정 잠금" });
    await user.type(within(dialog).getByLabelText("사유"), "퇴사");
    await user.click(within(dialog).getByRole("button", { name: "잠그기" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "이미 그 상태입니다.",
    );
  });
});
