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
}

export const meKey = ["me"] as const;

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
