import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { api } from "./client";
import type { R } from "./types";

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

export interface DashboardData {
  R: R;
  J: ToolStatus;
  S: ToolStatus;
  site: { jira: string; smartsheet: string };
}

export interface StatusData {
  J: ToolStatus;
  S: ToolStatus;
}

export const dashboardKey = ["dashboard"] as const;
export const statusKey = ["status"] as const;

export const STATUS_POLL_MS = 20_000;
export const FORCE_REFRESH_MS = 600_000;

const statusOptions = {
  queryKey: statusKey,
  queryFn: () => api.get<StatusData>("/api/usage/status/"),
  retry: false,
  staleTime: Infinity,
};

export function useDashboard() {
  return useQuery({
    queryKey: dashboardKey,
    queryFn: () => api.get<DashboardData>("/api/usage/dashboard/"),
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
    const loaded = client.getQueryData<DashboardData>(dashboardKey);
    if (loaded && timesOf(loaded) !== statusTimes) void client.invalidateQueries({ queryKey: dashboardKey });
  }, [client, statusTimes]);

  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void client.invalidateQueries({ queryKey: dashboardKey });
    }, FORCE_REFRESH_MS);
    return () => clearInterval(timer);
  }, [client]);
}

export function useStatus() {
  return useQuery(statusOptions);
}

export function useToolStates(): { J: ToolStatus; S: ToolStatus } | null {
  const status = useStatus().data;
  const dashboard = useDashboard().data;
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
