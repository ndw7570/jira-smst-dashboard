import { HttpResponse, http } from "msw";
import { describe, expect, it, vi } from "vitest";
import { fail, ok, server } from "../test/server";
import { api, hasSession, refreshKey, setAuthHandlers, setTokens } from "./client";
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
});
