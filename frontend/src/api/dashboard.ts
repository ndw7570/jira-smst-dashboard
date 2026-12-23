import { useQuery } from "@tanstack/react-query";
import { api } from "./client";
import type { Covered } from "../format";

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
  fill_error: FillError | null;
}

export interface FillError {
  error: string;
  at: number;
}

export type LevelKey = "space" | "project" | "ticket" | "workspace" | "sheet" | "row";

export interface Level {
  key: LevelKey;
  total: number | null;
  active: number;
}

export interface UnitOwner {
  name: string;
  email: string;
}

export interface UnitInfo {
  owner: UnitOwner | null;
  progress: { done: number; total: number } | null;
  created: { day: string; estimated: boolean } | null;
  first_activity: { day: string; before_history: boolean } | null;
}

export interface TreeNode extends Partial<UnitInfo> {
  id: string;
  name: string;
  value: number;
  people: number;
  last_days: number | null;
  children: TreeNode[];
}

export type ReclaimReason =
  | "deleted"
  | "inactive"
  | "reactivated"
  | "unassigned"
  | "declined"
  | "seat_changed"
  | "permission"
  | "other";

export type EventKind = "added" | "changed" | "removed";
export type EventSource = "snapshot" | "audit";

export interface ReclaimedAccount {
  name: string;
  email: string;
  day: string | null;
  prev_day: string | null;
  kind: EventKind | null;
  reason: ReclaimReason | null;
  changed_at: string | null;
  detail: string | null;
  source: EventSource | null;
  actor: string | null;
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

export interface MonthValue {
  month: string;
  value: number | null;
}

export interface TopUnit {
  id: string;
  name: string;
  value: number;
}

export interface QuietUnit extends Partial<UnitInfo> {
  id: string;
  name: string;
  last_day: string | null;
  workspace: string | null;
}

export interface Tool {
  accounts: number;
  accounts_note: string | null;
  used: number;
  unused: number;
  outsiders: number;
  items: number;
  account_items: number;
  per_person: number;
  levels: Level[];
  tree: TreeNode[];
  daily: DayValue[];
  top: TopUnit[];
  quiet: QuietUnit[];
  reclaim: Reclaim;
  history_from: string | null;
  fill_pending: number;
  seat_months: MonthValue[];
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

export interface JiraRisk {
  key: string;
  project: string;
  summary: string;
  assignee: string;
  due: string | null;
  overdue_days: number | null;
  priority: string | null;
  flagged: boolean;
  status: string;
  updated: string;
  url: string | null;
}

export interface JiraRiskTotal {
  overdue_open: number | null;
  open_total: number | null;
  day: string;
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
  prev: { from: string; to: string; covered: Covered };
  max_days: number;
  tools: { jira: Tool | null; smartsheet: Tool | null };
  reclaim_total: ReclaimTotal;
  persons: Person[];
  risk: Risk[] | null;
  risk_jira: JiraRisk[] | null;
  risk_jira_total: JiraRiskTotal | null;
  J: ToolStatus;
  S: ToolStatus;
  site: { jira: string; smartsheet: string };
  tv_enabled: boolean;
}

export interface QueryPeriod {
  from: string;
  to: string;
}

export const dashboardRoot = ["dashboard"] as const;

export const dashboardKey = (period: QueryPeriod) => [...dashboardRoot, period.from, period.to] as const;

function dashboardPath(period: QueryPeriod) {
  const params = new URLSearchParams();
  if (period.from) params.set("from", period.from);
  if (period.to) params.set("to", period.to);
  const query = params.toString();
  return query ? `/api/usage/dashboard/?${query}` : "/api/usage/dashboard/";
}

export function useDashboard(period: QueryPeriod) {
  return useQuery({
    queryKey: dashboardKey(period),
    queryFn: () => api.get<Dashboard>(dashboardPath(period)),
    retry: false,
    staleTime: Infinity,
  });
}

export function useToolStates(period: QueryPeriod): { J: ToolStatus; S: ToolStatus } | null {
  const dashboard = useDashboard(period).data;
  if (!dashboard) return null;
  return { J: dashboard.J, S: dashboard.S };
}

export interface CollectRequested {
  tool: "jira" | "smartsheet";
  requested_at: number;
}

export const postCollectFull = (tool: CollectRequested["tool"]) =>
  api.post<CollectRequested>("/api/usage/collect/full/", { tool });

export type DotState = "idle" | "ok" | "stale" | "error";

export function dotState(states: { J: ToolState; S: ToolState } | null): DotState {
  if (!states) return "idle";
  const both = [states.J, states.S];
  if (both.some((tool) => tool.error)) return "error";
  if (both.some((tool) => tool.stale)) return "stale";
  return "ok";
}

export function toolDotState(tool: ToolState): DotState {
  if (tool.error) return "error";
  if (tool.stale) return "stale";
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
