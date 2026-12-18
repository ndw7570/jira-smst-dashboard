import { useQuery } from "@tanstack/react-query";
import { api } from "./client";
import type { CountedPerson } from "./unit";

export type DayTool = "jira" | "smartsheet";

export interface DayUnit {
  id: string;
  name: string;
  value: number;
  people: number;
}

export interface Day {
  tool: DayTool;
  day: string;
  items: number;
  people: number;
  persons: CountedPerson[];
  outsiders: number;
  units: DayUnit[];
}

export const dayRoot = ["day"] as const;

export const dayKey = (tool: DayTool, day: string) => [...dayRoot, tool, day] as const;

export function useDay(tool: DayTool, day: string) {
  return useQuery({
    queryKey: dayKey(tool, day),
    queryFn: () => api.get<Day>(`/api/usage/day/?${new URLSearchParams({ tool, day }).toString()}`),
    retry: false,
    staleTime: Infinity,
  });
}
