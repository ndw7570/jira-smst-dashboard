import { ApiError, networkFailureMessage, unwrap } from "./envelope";

export interface Tokens {
  access: string;
  refresh: string;
}

export interface AuthHandlers {
  onSessionLost: (reason?: ApiError) => void;
  onPasswordRequired: () => void;
}

export const refreshKey = "ix-refresh";

let accessToken: string | null = null;
let pendingRefresh: Promise<void> | null = null;
let handlers: AuthHandlers | null = null;

export function setTokens(tokens: Tokens) {
  accessToken = tokens.access;
  sessionStorage.setItem(refreshKey, tokens.refresh);
}

export function clearTokens() {
  accessToken = null;
  sessionStorage.removeItem(refreshKey);
}

export function storedRefresh() {
  return sessionStorage.getItem(refreshKey);
}

export function hasSession() {
  return storedRefresh() !== null;
}

export function setAuthHandlers(next: AuthHandlers | null) {
  handlers = next;
}

async function send(method: string, path: string, body?: unknown): Promise<Response> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
  try {
    return await fetch(new URL(path, window.location.origin), {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, "NETWORK_ERROR", networkFailureMessage);
  }
}

function endSession(reason?: ApiError) {
  clearTokens();
  handlers?.onSessionLost(reason);
}

function endsSession(error: unknown) {
  return error instanceof ApiError && (error.status === 400 || error.status === 401);
}

async function renewTokens() {
  const refresh = storedRefresh();
  if (refresh === null) {
    const missing = new ApiError(401, "AUTH_REQUIRED", "로그인이 필요합니다.");
    endSession();
    throw missing;
  }
  try {
    setTokens(await unwrap<Tokens>(await send("POST", "/users/auth/refresh/", { refresh })));
  } catch (error) {
    if (endsSession(error)) endSession();
    throw error;
  }
}

function refreshOnce() {
  pendingRefresh ??= renewTokens().finally(() => {
    pendingRefresh = null;
  });
  return pendingRefresh;
}

const tokenEndpoints = ["/users/auth/login/", "/users/auth/google/", "/users/auth/refresh/"];

async function failureOf(response: Response) {
  return unwrap(response.clone()).then(
    () => null,
    (error: unknown) => error,
  );
}

async function request<T>(method: string, path: string, body: () => unknown = () => undefined): Promise<T> {
  let response = await send(method, path, body());
  if (response.status === 401 && !tokenEndpoints.includes(path) && hasSession()) {
    const failure = await failureOf(response);
    if (failure instanceof ApiError && failure.code === "TEMP_PASSWORD_EXPIRED") {
      endSession(failure);
      throw failure;
    }
    await refreshOnce();
    response = await send(method, path, body());
  }
  try {
    return await unwrap<T>(response);
  } catch (error) {
    if (error instanceof ApiError && error.code === "PASSWORD_CHANGE_REQUIRED") handlers?.onPasswordRequired();
    throw error;
  }
}

export const api = {
  get: <T>(path: string) => request<T>("GET", path),
  post: <T>(path: string, body?: unknown) => request<T>("POST", path, () => body),
  patch: <T>(path: string, body?: unknown) => request<T>("PATCH", path, () => body),
};

export async function logout() {
  try {
    if (hasSession()) await request("POST", "/users/auth/logout/", () => ({ refresh: storedRefresh() }));
  } finally {
    clearTokens();
  }
}
