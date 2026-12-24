import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { RouterProvider, createMemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { refreshKey } from "../api/client";
import { ApiError } from "../api/envelope";
import { googleErrorMessage } from "../auth/messages";
import { routes } from "../router";
import { fail, ok, operator, server } from "../test/server";
import { setViewport } from "../test/viewport";

function user() {
  return userEvent.setup({ delay: null });
}

function renderAt(path: string) {
  setViewport(1440);
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return router;
}

async function submitLogin(username = "kim", password = "pw-123456789!") {
  await user().type(screen.getByLabelText("아이디"), username);
  await user().type(screen.getByLabelText("비밀번호"), password);
  await user().click(screen.getByRole("button", { name: "로그인" }));
}

function storedValues() {
  const values: string[] = [];
  for (const store of [localStorage, sessionStorage]) {
    for (let i = 0; i < store.length; i += 1) {
      const key = store.key(i) as string;
      values.push(key, store.getItem(key) ?? "");
    }
  }
  return values.join("\n");
}

describe("login page", () => {
  it("shows the ID form, the divider, the Google button and the reset hint", () => {
    renderAt("/login");
    expect(screen.getByLabelText("아이디")).toBeInTheDocument();
    expect(screen.getByLabelText("비밀번호")).toBeInTheDocument();
    expect(screen.getByText("또는")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Google 계정으로 로그인/ })).toBeInTheDocument();
    expect(screen.getByText("비밀번호를 잊었으면 관리자에게 재발급을 요청하세요")).toBeInTheDocument();
  });

  it("disables the Google button as 준비 중 and loads no Google script without a client id", () => {
    vi.stubEnv("VITE_GOOGLE_CLIENT_ID", "");
    renderAt("/login");
    const button = screen.getByRole("button", { name: /Google 계정으로 로그인/ });
    expect(button).toBeDisabled();
    expect(button).toHaveTextContent("준비 중");
    expect(document.querySelector('script[src*="accounts.google.com"]')).toBeNull();
  });

  it("shows a retry button when the Google script fails to load", async () => {
    vi.stubEnv("VITE_GOOGLE_CLIENT_ID", "client-id.example");
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const append = vi.spyOn(document.head, "appendChild").mockImplementation((node) => {
      queueMicrotask(() => (node as HTMLScriptElement).onerror?.(new Event("error")));
      return node;
    });
    renderAt("/login");
    expect(await screen.findByRole("alert")).toHaveTextContent("Google 로그인을 불러오지 못했습니다");
    await user().click(screen.getByRole("button", { name: "다시 시도" }));
    await waitFor(() => expect(append).toHaveBeenCalledTimes(2));
    expect(await screen.findByRole("button", { name: "다시 시도" })).toBeInTheDocument();
    append.mockRestore();
  });

  it("treats a whitespace-only Google client id as empty", () => {
    vi.stubEnv("VITE_GOOGLE_CLIENT_ID", "   ");
    renderAt("/login");
    expect(screen.getByRole("button", { name: /Google 계정으로 로그인/ })).toBeDisabled();
    expect(document.querySelector('script[src*="accounts.google.com"]')).toBeNull();
  });

  it("logs in with ID and password, lands on the overview, and stores only the refresh token [A4-17]", async () => {
    let body: unknown = null;
    server.use(
      http.post("*/users/auth/login/", async ({ request }) => {
        body = await request.json();
        return ok({ access: "acc-login", refresh: "ref-login" });
      }),
      http.get("*/users/me/", ({ request }) =>
        request.headers.get("Authorization") === "Bearer acc-login" ? ok(operator) : fail(401, "AUTH_REQUIRED"),
      ),
    );
    const router = renderAt("/login");

    await submitLogin("kim", "pw-123456789!");

    await waitFor(() => expect(screen.getByRole("heading", { name: "개요" })).toBeInTheDocument());
    expect(router.state.location.pathname).toBe("/");
    expect(body).toEqual({ username: "kim", password: "pw-123456789!" });
    expect(sessionStorage.getItem(refreshKey)).toBe("ref-login");
    expect(storedValues()).not.toContain("acc-login");
  });

  it("returns to the page the user first asked for", async () => {
    server.use(
      http.post("*/users/auth/login/", () => ok({ access: "a", refresh: "r" })),
      http.get("*/api/usage/dashboard/", () => fail(500, "SERVER_ERROR")),
    );
    const router = renderAt("/people?f=none");

    await screen.findByRole("heading", { name: "로그인" });
    await submitLogin();

    await waitFor(() => expect(router.state.location.pathname).toBe("/people"));
    await waitFor(() => expect(screen.getByRole("heading", { name: "이용자별 현황" })).toBeInTheDocument());
    expect(router.state.location.search).toBe("?f=none");
  });

  it("returns to the overview with the TV period after logging in from the W key [f7 v0.0.5-1차-21]", async () => {
    server.use(http.post("*/users/auth/login/", () => ok({ access: "a", refresh: "r" })));
    const router = renderAt("/?from=2026-12-01&to=2026-12-22");

    await screen.findByRole("heading", { name: "로그인" });
    await submitLogin();

    await waitFor(() => expect(screen.getByRole("heading", { name: "개요" })).toBeInTheDocument());
    expect(router.state.location.pathname).toBe("/");
    expect(router.state.location.search).toBe("?from=2026-12-01&to=2026-12-22");
  });

  it.each([
    [401, "AUTH_FAILED", "아이디 또는 비밀번호가 맞지 않습니다"],
    [429, "RATE_LIMITED", "로그인 시도가 많습니다. 1분 뒤 다시 시도"],
    [401, "TEMP_PASSWORD_EXPIRED", "임시 비밀번호가 만료됐습니다. 관리자에게 재발급을 요청하세요"],
  ])("shows the message for %i %s", async (status, code, message) => {
    server.use(http.post("*/users/auth/login/", () => fail(status, code)));
    renderAt("/login");

    await submitLogin();

    expect(await screen.findByRole("alert")).toHaveTextContent(message);
  });

  it("shows the server message for other failures", async () => {
    server.use(http.post("*/users/auth/login/", () => fail(500, "SERVER_ERROR", "서버 오류")));
    renderAt("/login");

    await submitLogin();

    expect(await screen.findByRole("alert")).toHaveTextContent("서버 오류");
  });

  it("maps Google login error codes to the agreed messages", () => {
    const message = (status: number, code: string, text = "서버 문구") =>
      googleErrorMessage(new ApiError(status, code, text));
    expect(message(401, "GOOGLE_TOKEN_INVALID")).toBe("로그인을 확인하지 못했습니다");
    expect(message(403, "DOMAIN_NOT_ALLOWED")).toBe("회사 계정으로만 로그인할 수 있습니다");
    expect(message(403, "ACCOUNT_LOCKED")).toBe("잠긴 계정입니다. 관리자에게 문의하세요");
    expect(message(429, "RATE_LIMITED")).toBe("로그인 시도가 많습니다. 1분 뒤 다시 시도");
    expect(message(409, "GOOGLE_ACCOUNT_CONFLICT", "이미 있는 아이디입니다")).toBe(
      "이미 있는 아이디입니다",
    );
    expect(message(503, "GOOGLE_UNAVAILABLE", "Google 로그인에 연결하지 못했습니다")).toBe(
      "Google 로그인에 연결하지 못했습니다",
    );
  });
});

describe("route guard", () => {
  it("sends a visitor without a session to /login", async () => {
    const router = renderAt("/");
    await waitFor(() => expect(screen.getByRole("heading", { name: "로그인" })).toBeInTheDocument());
    expect(router.state.location.pathname).toBe("/login");
  });

  it("makes a temporary-password account pass through /password before the overview", async () => {
    let changed = false;
    let passwordBody: unknown = null;
    server.use(
      http.post("*/users/auth/login/", () => ok({ access: "temp-acc", refresh: "temp-ref" })),
      http.get("*/users/me/", () => ok({ ...operator, must_change_password: !changed })),
      http.post("*/users/password/", async ({ request }) => {
        passwordBody = await request.json();
        changed = true;
        return ok({ must_change_password: false, access: "new-acc", refresh: "new-ref" });
      }),
    );
    const router = renderAt("/login");

    await submitLogin("kim", "Temp-pass-1!");
    await waitFor(() => expect(screen.getByRole("heading", { name: "비밀번호 바꾸기" })).toBeInTheDocument());
    expect(router.state.location.pathname).toBe("/password");
    expect(screen.getByText("8자 이상 3종류 또는 12자 이상 2종류(대문자, 소문자, 숫자, 특수문자)")).toBeInTheDocument();

    await user().type(screen.getByLabelText("현재 비밀번호"), "Temp-pass-1!");
    await user().type(screen.getByLabelText("새 비밀번호"), "Brand-new-pass-2!");
    await user().type(screen.getByLabelText("새 비밀번호 확인"), "Brand-new-pass-2!");
    await user().click(screen.getByRole("button", { name: "바꾸기" }));

    await waitFor(() => expect(screen.getByRole("heading", { name: "개요" })).toBeInTheDocument());
    expect(router.state.location.pathname).toBe("/");
    expect(passwordBody).toEqual({ current_password: "Temp-pass-1!", new_password: "Brand-new-pass-2!" });
    expect(sessionStorage.getItem(refreshKey)).toBe("new-ref");
  });

  it("does not open the overview by typing / while the password is still temporary", async () => {
    sessionStorage.setItem(refreshKey, "temp-ref");
    server.use(http.get("*/users/me/", () => ok({ ...operator, must_change_password: true })));
    const router = renderAt("/");

    await waitFor(() => expect(screen.getByRole("heading", { name: "비밀번호 바꾸기" })).toBeInTheDocument());
    expect(router.state.location.pathname).toBe("/password");
  });

  it("refuses a mismatched confirmation without calling the server", async () => {
    sessionStorage.setItem(refreshKey, "r");
    let calls = 0;
    server.use(
      http.post("*/users/password/", () => {
        calls += 1;
        return ok({});
      }),
    );
    renderAt("/password");

    await user().type(await screen.findByLabelText("현재 비밀번호"), "Temp-pass-1!");
    await user().type(screen.getByLabelText("새 비밀번호"), "Brand-new-pass-2!");
    await user().type(screen.getByLabelText("새 비밀번호 확인"), "Brand-new-pass-3!");
    await user().click(screen.getByRole("button", { name: "바꾸기" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("새 비밀번호가 서로 다릅니다");
    expect(calls).toBe(0);
  });

  it("lists the server's validation messages for a weak new password", async () => {
    sessionStorage.setItem(refreshKey, "r");
    server.use(
      http.post("*/users/password/", () =>
        fail(400, "VALIDATION_FAILED", "입력값이 올바르지 않습니다. 확인하세요", [
          { field: "new_password", code: "password_too_short", message: "비밀번호가 너무 짧습니다." },
        ]),
      ),
    );
    renderAt("/password");

    await user().type(await screen.findByLabelText("현재 비밀번호"), "Temp-pass-1!");
    await user().type(screen.getByLabelText("새 비밀번호"), "short");
    await user().type(screen.getByLabelText("새 비밀번호 확인"), "short");
    await user().click(screen.getByRole("button", { name: "바꾸기" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("비밀번호가 너무 짧습니다.");
  });

  it("goes to /login exactly once when the refresh itself is rejected (no loop)", async () => {
    sessionStorage.setItem(refreshKey, "dead-ref");
    let meCalls = 0;
    let refreshCalls = 0;
    server.use(
      http.get("*/users/me/", () => {
        meCalls += 1;
        return fail(401, "AUTH_REQUIRED");
      }),
      http.post("*/users/auth/refresh/", () => {
        refreshCalls += 1;
        return fail(401, "TOKEN_INVALID");
      }),
    );
    const router = renderAt("/");
    const pushes: string[] = [];
    router.subscribe((state) => pushes.push(state.location.pathname));

    await waitFor(() => expect(screen.getByRole("heading", { name: "로그인" })).toBeInTheDocument());
    await new Promise((resolve) => setTimeout(resolve, 100));

    expect(router.state.location.pathname).toBe("/login");
    expect(refreshCalls).toBe(1);
    expect(meCalls).toBe(1);
    expect(pushes.filter((path) => path === "/login")).toHaveLength(1);
    expect(sessionStorage.getItem(refreshKey)).toBeNull();
  });

  it("shows the no-access page with exits for an account below operator", async () => {
    sessionStorage.setItem(refreshKey, "r");
    let logoutBody: unknown = null;
    server.use(
      http.get("*/users/me/", () => ok({ ...operator, tier: "user" })),
      http.post("*/users/auth/logout/", async ({ request }) => {
        logoutBody = await request.json();
        return ok(null);
      }),
    );
    const router = renderAt("/");

    await waitFor(() => expect(screen.getByRole("heading", { name: "볼 권한이 없습니다" })).toBeInTheDocument());
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "다른 계정으로 로그인" })).toBeInTheDocument();

    await user().click(screen.getByRole("button", { name: "로그아웃" }));

    await waitFor(() => expect(router.state.location.pathname).toBe("/login"));
    expect(logoutBody).toEqual({ refresh: "r" });
    expect(sessionStorage.getItem(refreshKey)).toBeNull();
  });

  it("shows the me failure with 다시 시도 that recovers", async () => {
    sessionStorage.setItem(refreshKey, "r");
    let up = false;
    server.use(
      http.get("*/users/me/", () => (up ? ok(operator) : fail(500, "SERVER_ERROR", "서버 오류"))),
    );
    renderAt("/");

    expect(await screen.findByRole("alert")).toHaveTextContent("서버 오류");
    up = true;
    await user().click(screen.getByRole("button", { name: "다시 시도" }));

    await waitFor(() => expect(screen.getByRole("heading", { name: "개요" })).toBeInTheDocument());
  });

  it("offers 로그아웃 on the me failure screen", async () => {
    sessionStorage.setItem(refreshKey, "r");
    server.use(
      http.get("*/users/me/", () => HttpResponse.error()),
      http.post("*/users/auth/logout/", () => HttpResponse.error()),
    );
    const router = renderAt("/");

    expect(await screen.findByRole("alert")).toHaveTextContent("서버에 연결하지 못했습니다");
    await user().click(screen.getByRole("button", { name: "로그아웃" }));

    await waitFor(() => expect(router.state.location.pathname).toBe("/login"));
    expect(sessionStorage.getItem(refreshKey)).toBeNull();
  });

  it("sends an expired temporary-password session to /login with the expiry message", async () => {
    sessionStorage.setItem(refreshKey, "r");
    server.use(http.get("*/users/me/", () => fail(401, "TEMP_PASSWORD_EXPIRED", "임시 비밀번호가 만료되었습니다.")));
    const router = renderAt("/");

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "임시 비밀번호가 만료됐습니다. 관리자에게 재발급을 요청하세요",
    );
    expect(router.state.location.pathname).toBe("/login");
    expect(sessionStorage.getItem(refreshKey)).toBeNull();
  });

  it("offers 로그아웃 on the password page", async () => {
    sessionStorage.setItem(refreshKey, "r");
    server.use(http.post("*/users/auth/logout/", () => ok(null)));
    const router = renderAt("/password");

    await user().click(await screen.findByRole("button", { name: "로그아웃" }));

    await waitFor(() => expect(router.state.location.pathname).toBe("/login"));
    expect(sessionStorage.getItem(refreshKey)).toBeNull();
  });
});

describe("user menu", () => {
  it("shows the username with 비밀번호 바꾸기 and 로그아웃", async () => {
    sessionStorage.setItem(refreshKey, "r");
    server.use(http.post("*/users/auth/logout/", () => ok(null)));
    const router = renderAt("/");

    await user().click(await screen.findByRole("button", { name: "kim" }));
    expect(screen.getByRole("link", { name: "비밀번호 바꾸기" })).toHaveAttribute("href", "/password");

    await user().click(screen.getByRole("button", { name: "로그아웃" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/login"));
  });
});
