import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { api } from "./client";

export type LoginMethod = "password" | "google";
export type LoginResult = "ok" | "fail";
export type FailReason =
  | "bad_password"
  | "no_user"
  | "locked"
  | "expired"
  | "throttled"
  | "google_denied"
  | "google_off";

export interface LoginOk {
  at: number;
  login_id: string;
  name: string | null;
  ip: string | null;
  role: string | null;
  method: LoginMethod;
  device: string | null;
  temp_password: boolean;
}

export interface LoginFailId {
  login_id: string;
  known: boolean;
  streak: number;
  last_fail: number;
  last_ok: number | null;
}

export interface LoginSummary {
  ok: LoginOk[];
  fail: LoginFailId[];
  today: { ok: number; fail: number };
  keep_days: number;
}

export interface LoginRow extends LoginOk {
  known: boolean;
  result: LoginResult;
  fail_reason: FailReason | null;
  user_agent: string | null;
}

export interface LoginPage {
  rows: LoginRow[];
  page: number;
  has_more: boolean;
  keep_days: number;
}

export interface LoginFilter {
  result: LoginResult | null;
  loginId: string;
  from: string;
  to: string;
}

export const FAIL_REASON_TEXT: Record<FailReason, string> = {
  bad_password: "비밀번호 틀림",
  no_user: "없는 ID",
  locked: "잠긴 계정",
  expired: "임시 비밀번호 만료",
  throttled: "시도 제한",
  google_denied: "Google 거부",
  google_off: "Google 꺼짐",
};

export const METHOD_TEXT: Record<LoginMethod, string> = { password: "비밀번호", google: "Google" };

export function loginSearch(filter: LoginFilter, page: number): string {
  const search = new URLSearchParams();
  if (filter.result !== null) search.set("result", filter.result);
  if (filter.loginId.trim() !== "") search.set("login_id", filter.loginId.trim());
  if (filter.from !== "") search.set("from", filter.from);
  if (filter.to !== "") search.set("to", filter.to);
  search.set("page", String(page));
  return `?${search.toString()}`;
}

export function useLoginSummary(enabled: boolean) {
  return useQuery({
    queryKey: ["logins", "summary"],
    queryFn: () => api.get<LoginSummary>("/api/auth/logins/summary/"),
    enabled,
    retry: false,
  });
}

export function useLoginPages(filter: LoginFilter) {
  return useInfiniteQuery({
    queryKey: ["logins", "list", filter],
    queryFn: ({ pageParam }) => api.get<LoginPage>(`/api/auth/logins/${loginSearch(filter, pageParam)}`),
    initialPageParam: 1,
    getNextPageParam: (last: LoginPage) => (last.has_more ? last.page + 1 : undefined),
    retry: false,
  });
}
