import { useQuery } from "@tanstack/react-query";
import { api } from "./client";

export type PeopleWorkTool = "all" | "jira" | "smartsheet";

export type WorkToolKey = "jira" | "smartsheet";

export interface PeopleWorkSummary {
  people_total: number;
  people_active: number;
  task_total: number | null;
  done_total: number | null;
  rate: number | null;
  overdue: number | null;
}

export interface WorkUnit {
  tool: WorkToolKey;
  id: string;
  name: string;
  task_total: number | null;
  todo: number | null;
  doing: number | null;
  done: number | null;
  rate: number | null;
  overdue: number | null;
  sheet_rate?: number | null;
  activity: number;
}

export interface WorkPerson {
  key: string;
  name: string;
  email: string;
  tools: WorkToolKey[];
  unit_count: number;
  task_total: number | null;
  todo: number | null;
  doing: number | null;
  done: number | null;
  rate: number | null;
  overdue: number | null;
  activity: number;
  activity_jira: number;
  activity_smartsheet: number;
  active_days: number;
  last_activity_day: string | null;
  daily: number[];
  units: WorkUnit[];
}

export interface PeopleWork {
  summary: PeopleWorkSummary;
  people: WorkPerson[];
}

export interface PeopleWorkQuery {
  from: string;
  to: string;
  tool: PeopleWorkTool;
}

export const peopleWorkRoot = ["people-work"] as const;

export const peopleWorkKey = (query: PeopleWorkQuery) => [...peopleWorkRoot, query.from, query.to, query.tool] as const;

export function peopleWorkPath({ from, to, tool }: PeopleWorkQuery) {
  return `/api/usage/people-work/?${new URLSearchParams({ start: from, end: to, tool }).toString()}`;
}

export function usePeopleWork(query: PeopleWorkQuery, enabled: boolean) {
  return useQuery({
    queryKey: peopleWorkKey(query),
    queryFn: () => api.get<PeopleWork>(peopleWorkPath(query)),
    enabled,
    retry: false,
    staleTime: Infinity,
  });
}
