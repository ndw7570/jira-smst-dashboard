import { useQuery } from "@tanstack/react-query";
import { api } from "./client";

export type PeopleWorkTool = "all" | "jira" | "smartsheet";

export type WorkToolKey = "jira" | "smartsheet";

export interface PeopleWorkSummary {
  people_active: number;
  task_total: number;
  done_total: number;
  rate: number | null;
  overdue: number;
}

export interface WorkUnit {
  tool: WorkToolKey;
  id: string;
  name: string;
  task_total: number;
  todo: number;
  doing: number;
  done: number;
  rate: number | null;
  overdue: number | null;
  activity: number;
}

export interface WorkPerson {
  key: string;
  name: string;
  email: string;
  tools: WorkToolKey[];
  unit_count: number;
  task_total: number;
  todo: number;
  doing: number;
  done: number;
  rate: number | null;
  overdue: number | null;
  activity: number;
  active_days: number;
  last_activity_day: string | null;
  daily: number[];
  units: WorkUnit[];
}

export interface PeopleWork {
  summary: PeopleWorkSummary;
  people: WorkPerson[];
  ss_sheets_without_assignee: number;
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
