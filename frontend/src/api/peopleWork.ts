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
  start_date: string | null;
  start_is_created: boolean | null;
  end_date: string | null;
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
  start_date: string | null;
  start_is_created: boolean | null;
  end_date: string | null;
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

export type WorkStage = "todo" | "doing" | "done";

export interface WorkTicket {
  key: string;
  url: string | null;
  summary: string;
  parent_key: string | null;
  parent_summary: string | null;
  stage: WorkStage;
  start_date: string | null;
  start_is_created: boolean | null;
  end_date: string | null;
  done_date: string | null;
  overdue: boolean;
  priority: string | null;
  updated_at: string | null;
}

export interface WorkTickets {
  total: number;
  page: number;
  page_size: number;
  tickets: WorkTicket[];
}

export interface WorkTicketsQuery {
  person: string;
  stage: WorkStage;
  unit: string | null;
  from: string;
  to: string;
  page: number;
}

export const workTicketsKey = (query: WorkTicketsQuery) =>
  [...peopleWorkRoot, "tickets", query.person, query.stage, query.unit ?? "", query.from, query.to, query.page] as const;

export function workTicketsPath({ person, stage, unit, from, to, page }: WorkTicketsQuery) {
  const params = new URLSearchParams({ person, stage });
  if (unit !== null) params.set("unit", unit);
  params.set("start", from);
  params.set("end", to);
  params.set("page", String(page));
  return `/api/usage/people-work/tickets/?${params.toString()}`;
}

export function useWorkTickets(query: WorkTicketsQuery) {
  return useQuery({
    queryKey: workTicketsKey(query),
    queryFn: () => api.get<WorkTickets>(workTicketsPath(query)),
    retry: false,
    staleTime: Infinity,
  });
}
