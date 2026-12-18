import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { refreshToday } from "../period/usePeriod";
import { api } from "./client";

export interface LastRun {
  kind: string;
  status: "running" | "ok" | "failed";
  started_at: number;
  finished_at: number | null;
  error: string | null;
}

export interface ToolState {
  at: number | null;
  error: string | null;
  stale: string | null;
}

export interface ToolStatus extends ToolState {
  last_run: LastRun | null;
}

export type LevelKey = "space" | "project" | "ticket" | "workspace" | "sheet" | "row";

export interface Level {
  key: LevelKey;
  total: number | null;
  active: number;
}

export interface TreeNode {
  id: string;
  name: string;
  value: number;
  last_days: number | null;
  children: TreeNode[];
}

export type ReclaimReason = "deleted" | "inactive" | "unassigned" | "declined" | "seat_changed" | "other";

export interface ReclaimedAccount {
  name: string;
  email: string;
  day: string | null;
  prev_day: string | null;
  reason: ReclaimReason | null;
  changed_at: string | null;
  last: string | null;
}

export interface NewAccount {
  name: string;
  email: string;
  day: string | null;
}

export interface Reclaim {
  target: number | null;
  reclaimed: number | null;
  new: number | null;
  remaining: number;
  note: string | null;
  reclaimed_list: ReclaimedAccount[];
  new_list: NewAccount[];
}

export interface DayValue {
  day: string;
  value: number;
}

export interface NameValue {
  name: string;
  value: number;
}

export interface QuietUnit {
  name: string;
  last_day: string | null;
}

export interface Tool {
  accounts: number;
  accounts_note: string | null;
  used: number;
  unused: number;
  outsiders: number;
  items: number;
  per_person: number;
  levels: Level[];
  tree: TreeNode[];
  daily: DayValue[];
  top: NameValue[];
  quiet: QuietUnit[];
  reclaim: Reclaim;
  history_from: string | null;
}

export interface PersonTool {
  used: boolean;
  last: string | null;
  count: number;
  units: [string, number][];
}

export interface Person {
  name: string;
  email: string;
  j: PersonTool | null;
  s: PersonTool | null;
}

export interface Risk {
  t: string;
  sh: string;
  as: string;
  ro: string;
  desc: string;
  st: string;
  m: string | null;
}

export interface ReclaimTotal {
  target: number | null;
  reclaimed: number | null;
  new: number | null;
  remaining: number | null;
}

export interface Dashboard {
  today: string;
  period: { from: string; to: string; days: number };
  prev: { from: string; to: string };
  max_days: number;
  tools: { jira: Tool | null; smartsheet: Tool | null };
  reclaim_total: ReclaimTotal;
  persons: Person[];
  risk: Risk[] | null;
  J: ToolStatus;
  S: ToolStatus;
  site: { jira: string; smartsheet: string };
}

export interface StatusData {
  J: ToolStatus;
  S: ToolStatus;
}

export interface QueryPeriod {
  from: string;
  to: string;
}

export const dashboardRoot = ["dashboard"] as const;
export const statusKey = ["status"] as const;

export const STATUS_POLL_MS = 20_000;
export const FORCE_REFRESH_MS = 600_000;

export const dashboardKey = (period: QueryPeriod) => [...dashboardRoot, period.from, period.to] as const;

function dashboardPath(period: QueryPeriod) {
  const params = new URLSearchParams();
  if (period.from) params.set("from", period.from);
  if (period.to) params.set("to", period.to);
  const query = params.toString();
  return query ? `/api/usage/dashboard/?${query}` : "/api/usage/dashboard/";
}

const statusOptions = {
  queryKey: statusKey,
  queryFn: () => api.get<StatusData>("/api/usage/status/"),
  retry: false,
  staleTime: Infinity,
};

export function useDashboard(period: QueryPeriod) {
  return useQuery({
    queryKey: dashboardKey(period),
    queryFn: () => api.get<Dashboard>(dashboardPath(period)),
    retry: false,
    staleTime: Infinity,
  });
}

const timesOf = (state: { J: ToolState; S: ToolState }) => `${state.J.at}|${state.S.at}`;

export function useStatusPoll() {
  const client = useQueryClient();
  const status = useQuery({ ...statusOptions, refetchInterval: STATUS_POLL_MS });
  const statusTimes = status.data ? timesOf(status.data) : null;

  useEffect(() => {
    if (statusTimes === null) return;
    refreshToday();
    const stale = client
      .getQueriesData<Dashboard>({ queryKey: dashboardRoot })
      .some(([, loaded]) => loaded !== undefined && timesOf(loaded) !== statusTimes);
    if (stale) void client.invalidateQueries({ queryKey: dashboardRoot });
  }, [client, statusTimes, status.dataUpdatedAt]);

  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState !== "visible") return;
      refreshToday();
      void client.invalidateQueries({ queryKey: dashboardRoot });
    }, FORCE_REFRESH_MS);
    return () => clearInterval(timer);
  }, [client]);
}

export function useStatus() {
  return useQuery(statusOptions);
}

export function useToolStates(period: QueryPeriod): { J: ToolStatus; S: ToolStatus } | null {
  const status = useStatus().data;
  const dashboard = useDashboard(period).data;
  if (status) return status;
  if (!dashboard) return null;
  return { J: dashboard.J, S: dashboard.S };
}

export type DotState = "idle" | "ok" | "stale" | "error";

export function dotState(states: { J: ToolState; S: ToolState } | null): DotState {
  if (!states) return "idle";
  const both = [states.J, states.S];
  if (both.some((tool) => tool.error)) return "error";
  if (both.some((tool) => tool.stale)) return "stale";
  return "ok";
}

export const DOT_TAG: Record<DotState, string> = {
  idle: "",
  ok: "정상",
  stale: "갱신 지연",
  error: "수집 전/실패",
};

export function referenceTime(states: { J: ToolState; S: ToolState } | null): number | null {
  if (!states) return null;
  const times = [states.J.at, states.S.at].filter((at): at is number => at !== null);
  return times.length ? Math.min(...times) : null;
}
