import { HttpResponse, http } from "msw";
import { describe, expect, it, vi } from "vitest";
import { fail, ok, server } from "../test/server";
import { api, hasSession, logout, refreshKey, setAuthHandlers, setTokens } from "./client";
import { ApiError } from "./envelope";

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

describe("api client", () => {
  it("unwraps results and sends the in-memory access token", async () => {
    let seen: string | null = null;
    server.use(
      http.get("*/api/thing/", ({ request }) => {
        seen = request.headers.get("Authorization");
        return ok({ value: 7 });
      }),
    );
    setTokens({ access: "a1", refresh: "r1" });

    await expect(api.get<{ value: number }>("/api/thing/")).resolves.toEqual({ value: 7 });
    expect(seen).toBe("Bearer a1");
  });

  it("turns a failure envelope into ApiError with status, code and message", async () => {
    server.use(http.post("*/api/thing/", () => fail(400, "VALIDATION_FAILED", "입력값을 확인해 주세요.")));
    setTokens({ access: "a1", refresh: "r1" });

    const error = await api.post("/api/thing/", { x: 1 }).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 400, code: "VALIDATION_FAILED", message: "입력값을 확인해 주세요." });
  });

  it("refreshes once for three concurrent 401s and stores the rotated refresh", async () => {
    const refreshBodies: unknown[] = [];
    server.use(
      http.get("*/api/thing/:n/", ({ request, params }) =>
        request.headers.get("Authorization") === "Bearer a2"
          ? ok({ n: params.n })
          : fail(401, "TOKEN_INVALID"),
      ),
      http.post("*/users/auth/refresh/", async ({ request }) => {
        refreshBodies.push(await request.json());
        await new Promise((resolve) => setTimeout(resolve, 20));
        return ok({ access: "a2", refresh: "r2" });
      }),
    );
    setTokens({ access: "a1", refresh: "r1" });

    const results = await Promise.all(["1", "2", "3"].map((n) => api.get(`/api/thing/${n}/`)));

    expect(results).toEqual([{ n: "1" }, { n: "2" }, { n: "3" }]);
    expect(refreshBodies).toEqual([{ refresh: "r1" }]);
    expect(sessionStorage.getItem(refreshKey)).toBe("r2");
  });

  it("drops the session and reports it once when the refresh itself is rejected", async () => {
    let refreshCalls = 0;
    server.use(
      http.get("*/api/thing/:n/", () => fail(401, "TOKEN_INVALID")),
      http.post("*/users/auth/refresh/", () => {
        refreshCalls += 1;
        return fail(401, "TOKEN_INVALID");
      }),
    );
    const onSessionLost = vi.fn();
    setAuthHandlers({ onSessionLost, onPasswordRequired: vi.fn() });
    setTokens({ access: "a1", refresh: "r1" });

    const outcomes = await Promise.allSettled(["1", "2"].map((n) => api.get(`/api/thing/${n}/`)));
    await api.get("/api/thing/3/").catch(() => undefined);

    expect(outcomes.every((outcome) => outcome.status === "rejected")).toBe(true);
    expect(refreshCalls).toBe(1);
    expect(onSessionLost).toHaveBeenCalledTimes(1);
    expect(hasSession()).toBe(false);
    expect(sessionStorage.getItem(refreshKey)).toBeNull();
  });

  it("does not refresh on a 401 from the login endpoint", async () => {
    let refreshCalls = 0;
    server.use(
      http.post("*/users/auth/login/", () => fail(401, "AUTH_FAILED")),
      http.post("*/users/auth/refresh/", () => {
        refreshCalls += 1;
        return ok({ access: "x", refresh: "y" });
      }),
    );
    setTokens({ access: "a1", refresh: "r1" });

    await expect(api.post("/users/auth/login/", { username: "u", password: "p" })).rejects.toMatchObject({
      status: 401,
    });
    expect(refreshCalls).toBe(0);
  });

  it("reports a password change requirement", async () => {
    server.use(http.get("*/api/thing/", () => fail(403, "PASSWORD_CHANGE_REQUIRED")));
    const onPasswordRequired = vi.fn();
    setAuthHandlers({ onSessionLost: vi.fn(), onPasswordRequired });
    setTokens({ access: "a1", refresh: "r1" });

    await expect(api.get("/api/thing/")).rejects.toMatchObject({ status: 403 });
    expect(onPasswordRequired).toHaveBeenCalledTimes(1);
  });

  it("turns a network failure into a readable ApiError", async () => {
    server.use(http.get("*/api/thing/", () => HttpResponse.error()));
    setTokens({ access: "a1", refresh: "r1" });

    await expect(api.get("/api/thing/")).rejects.toMatchObject({
      status: 0,
      message: "서버에 연결하지 못했습니다. 잠시 뒤 다시 시도하세요",
    });
  });

  it("turns a non-envelope response into a readable ApiError", async () => {
    server.use(http.get("*/api/thing/", () => new HttpResponse("<html>", { status: 502 })));
    setTokens({ access: "a1", refresh: "r1" });

    await expect(api.get("/api/thing/")).rejects.toMatchObject({
      status: 502,
      message: "서버가 알 수 없는 응답을 보냈습니다 (HTTP 502)",
    });
  });

  it("keeps the access token out of both storages, even after rotation", async () => {
    server.use(
      http.get("*/api/thing/", ({ request }) =>
        request.headers.get("Authorization") === "Bearer access-two" ? ok({ secret: "R-data" }) : fail(401, "TOKEN_INVALID"),
      ),
      http.post("*/users/auth/refresh/", () => ok({ access: "access-two", refresh: "refresh-two" })),
    );
    setTokens({ access: "access-one", refresh: "refresh-one" });

    await api.get("/api/thing/");

    const stored = storedValues();
    expect(stored).not.toContain("access-one");
    expect(stored).not.toContain("access-two");
    expect(stored).not.toContain("R-data");
    expect(sessionStorage.getItem(refreshKey)).toBe("refresh-two");
  });

  it("logs out after the access token expired by refreshing first and sending the rotated refresh", async () => {
    const logoutBodies: unknown[] = [];
    server.use(
      http.post("*/users/auth/logout/", async ({ request }) => {
        if (request.headers.get("Authorization") !== "Bearer a2") return fail(401, "TOKEN_INVALID");
        logoutBodies.push(await request.json());
        return ok(null);
      }),
      http.post("*/users/auth/refresh/", () => ok({ access: "a2", refresh: "r2" })),
    );
    setTokens({ access: "expired", refresh: "r1" });

    await logout();

    expect(logoutBodies).toEqual([{ refresh: "r2" }]);
    expect(hasSession()).toBe(false);
  });

  it("ends the session without refreshing when the temporary password expired", async () => {
    let refreshCalls = 0;
    server.use(
      http.get("*/users/me/", () => fail(401, "TEMP_PASSWORD_EXPIRED", "임시 비밀번호가 만료되었습니다.")),
      http.post("*/users/auth/refresh/", () => {
        refreshCalls += 1;
        return ok({ access: "a2", refresh: "r2" });
      }),
    );
    const onSessionLost = vi.fn();
    setAuthHandlers({ onSessionLost, onPasswordRequired: vi.fn() });
    setTokens({ access: "a1", refresh: "r1" });

    await expect(api.get("/users/me/")).rejects.toMatchObject({ code: "TEMP_PASSWORD_EXPIRED" });
    expect(refreshCalls).toBe(0);
    expect(hasSession()).toBe(false);
    expect(onSessionLost).toHaveBeenCalledWith(expect.objectContaining({ code: "TEMP_PASSWORD_EXPIRED" }));
  });

  it.each([
    ["a 503", () => fail(503, "SERVER_ERROR", "서버 오류")],
    ["a network failure", () => HttpResponse.error()],
  ])("keeps the session when the refresh fails with %s", async (_label, refreshReply) => {
    server.use(
      http.get("*/api/thing/", () => fail(401, "TOKEN_INVALID")),
      http.post("*/users/auth/refresh/", refreshReply),
    );
    const onSessionLost = vi.fn();
    setAuthHandlers({ onSessionLost, onPasswordRequired: vi.fn() });
    setTokens({ access: "a1", refresh: "r1" });

    await expect(api.get("/api/thing/")).rejects.toBeInstanceOf(ApiError);
    expect(onSessionLost).not.toHaveBeenCalled();
    expect(sessionStorage.getItem(refreshKey)).toBe("r1");
  });

  it("ends the session when the refresh is rejected with 400", async () => {
    server.use(
      http.get("*/api/thing/", () => fail(401, "TOKEN_INVALID")),
      http.post("*/users/auth/refresh/", () => fail(400, "VALIDATION_FAILED")),
    );
    setTokens({ access: "a1", refresh: "r1" });

    await expect(api.get("/api/thing/")).rejects.toMatchObject({ status: 400 });
    expect(hasSession()).toBe(false);
  });
});

describe("api client patch", () => {
  it("sends PATCH with a JSON body and unwraps results", async () => {
    let seen: { method: string; body: unknown; auth: string | null } | null = null;
    server.use(
      http.patch("*/api/thing/", async ({ request }) => {
        seen = { method: request.method, body: await request.json(), auth: request.headers.get("Authorization") };
        return ok({ done: true });
      }),
    );
    setTokens({ access: "a1", refresh: "r1" });

    await expect(api.patch<{ done: boolean }>("/api/thing/", { tier: "operator" })).resolves.toEqual({ done: true });
    expect(seen).toEqual({ method: "PATCH", body: { tier: "operator" }, auth: "Bearer a1" });
  });

  it("refreshes once on 401 and retries the PATCH", async () => {
    let calls = 0;
    server.use(
      http.patch("*/api/thing/", ({ request }) => {
        calls += 1;
        return request.headers.get("Authorization") === "Bearer a2" ? ok({ done: true }) : fail(401, "AUTH_REQUIRED", "만료");
      }),
      http.post("*/users/auth/refresh/", () => ok({ access: "a2", refresh: "r2" })),
    );
    setTokens({ access: "a1", refresh: "r1" });

    await expect(api.patch("/api/thing/", { x: 1 })).resolves.toEqual({ done: true });
    expect(calls).toBe(2);
  });

  it("turns a failure envelope into ApiError", async () => {
    server.use(http.patch("*/api/thing/", () => fail(409, "STATE_CONFLICT", "이미 그 상태입니다.")));
    setTokens({ access: "a1", refresh: "r1" });

    await expect(api.patch("/api/thing/", { x: 1 })).rejects.toMatchObject({ status: 409, code: "STATE_CONFLICT" });
  });
});
