import { useQuery } from "@tanstack/react-query";
import { api } from "./client";

export type Tier = "user" | "operator" | "admin" | "master";

export interface Account {
  id: number;
  username: string;
  email: string;
  role: string | null;
  is_superuser: boolean;
  tier: Tier;
  is_active: boolean;
}

export interface TempPassword {
  username: string;
  temp_password: string;
  temp_password_days: number;
}

export const accountsKey = ["accounts"] as const;

export const accountRole = "viewer";

export const tierOrder: Tier[] = ["user", "operator", "admin", "master"];

export const tierLabels: Record<Tier, string> = {
  user: "일반사용자",
  operator: "운영자",
  admin: "관리자",
  master: "시스템 관리자",
};

const rank = (tier: Tier) => tierOrder.indexOf(tier);

export function grantableTiers(actor: Tier): Tier[] {
  if (actor === "admin") return tierOrder.filter((tier) => rank(tier) <= rank("admin"));
  return rank(actor) >= rank("admin")
    ? tierOrder.filter((tier) => rank(tier) < rank(actor))
    : [];
}

export function canManage(actor: Tier, target: Tier) {
  if (actor === "master" && target === "master") return true;
  if (actor === "admin") return rank(target) <= rank("admin");
  return rank(target) < rank(actor);
}

export function outranks(actor: Tier, target: Tier) {
  return rank(target) < rank(actor);
}

export function useAccounts() {
  return useQuery({
    queryKey: accountsKey,
    queryFn: () => api.get<Account[]>("/users/accounts/"),
    retry: false,
  });
}

export const createAccount = (loginId: string) =>
  api.post<Account & TempPassword>("/users/accounts/", {
    login_id: loginId,
    role: accountRole,
  });

export const resetPassword = (id: number) =>
  api.post<TempPassword>(`/users/accounts/${id}/password/reset/`);

export const changeTier = (id: number, tier: Tier) =>
  api.patch<Account>(`/users/accounts/${id}/tier/`, { tier });

export const setActive = (id: number, isActive: boolean, reason: string) =>
  api.patch<Account>(`/users/accounts/${id}/active/`, {
    is_active: isActive,
    reason,
  });
