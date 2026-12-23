import { useQuery } from "@tanstack/react-query";
import { api, hasSession } from "../api/client";

export interface Me {
  id: number;
  username: string;
  email: string;
  role: string | null;
  is_superuser: boolean;
  tier: "user" | "operator" | "admin" | "master";
  grantable_roles: string[];
  must_change_password: boolean;
  people_work_enabled?: boolean;
}

export const meKey = ["me"] as const;

export const adminTiers: ReadonlyArray<Me["tier"]> = ["admin", "master"];

export const viewerTiers: ReadonlyArray<Me["tier"]> = ["operator", "admin", "master"];

export function useMe() {
  return useQuery({
    queryKey: meKey,
    queryFn: () => api.get<Me>("/users/me/"),
    enabled: hasSession(),
    retry: false,
    staleTime: Infinity,
  });
}

export function useIsSystemAdmin() {
  return useMe().data?.tier === "master";
}

export function useIsAdmin() {
  const me = useMe();
  return me.data !== undefined && adminTiers.includes(me.data.tier);
}

export function useShowsPeopleWork() {
  const me = useMe().data;
  return me !== undefined && adminTiers.includes(me.tier) && me.people_work_enabled === true;
}
