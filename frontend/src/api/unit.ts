import { useQuery } from "@tanstack/react-query";
import { api } from "./client";
import type { QueryPeriod, TreeNode, UnitInfo } from "./dashboard";

export type UnitKind = "space" | "workspace" | "sheet";

export interface UnitPerson {
  name: string;
  email: string;
  count: number;
  last: string | null;
  listed: boolean;
}

export interface CountedPerson {
  name: string;
  email: string;
  count: number;
}

export interface Unit extends UnitInfo {
  id: string;
  name: string;
  tool: "jira" | "smartsheet";
  kind: UnitKind;
  parent: { id: string; name: string } | null;
  period: { from: string; to: string; days: number };
  items: number;
  people: number;
  last_days: number | null;
  persons: UnitPerson[];
  outsiders: number;
  children: TreeNode[];
  last_day: string | null;
  last_persons: CountedPerson[];
}

export const unitRoot = ["unit"] as const;

export const unitKey = (id: string, period: QueryPeriod) => [...unitRoot, id, period.from, period.to] as const;

function unitPath(id: string, period: QueryPeriod) {
  const params = new URLSearchParams({ id });
  if (period.from) params.set("from", period.from);
  if (period.to) params.set("to", period.to);
  return `/api/usage/unit/?${params.toString()}`;
}

export function useUnit(id: string, period: QueryPeriod) {
  return useQuery({
    queryKey: unitKey(id, period),
    queryFn: () => api.get<Unit>(unitPath(id, period)),
    retry: false,
    staleTime: Infinity,
  });
}
