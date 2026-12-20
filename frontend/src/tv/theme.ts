import { createContext, useContext } from "react";
import type { TvToolKey } from "../api/tv";

export const STAGE_W = 1920;
export const STAGE_H = 1080;
export const SAFE = 48;

export const C = {
  page: "#0b0f19",
  bg: "#111827",
  card: "#1f2937",
  track: "#374151",
  line: "#374151",
  rest: "#4b5563",
  ink: "#f3f4f6",
  sub: "#9ca3af",
  dim: "#6b7280",
  jira: "#3b82f6",
  jiraSoft: "#93c5fd",
  ss: "#f97316",
  ssSoft: "#fdba74",
  ok: "#22c55e",
  okSoft: "#bbf7d0",
  bad: "#ef4444",
  badSoft: "#fecaca",
  warn: "#f59e0b",
  warnSoft: "#fde68a",
  vio: "#a78bfa",
};

export const TOOL_COLOR: Record<TvToolKey, string> = { jira: C.jira, smartsheet: C.ss };
export const TOOL_LABEL: Record<TvToolKey, string> = { jira: "Jira", smartsheet: "Smartsheet" };
export const TOOLS: TvToolKey[] = ["jira", "smartsheet"];

export interface Scale {
  label: number;
  body: number;
  big: number;
  title: number;
}

export const ROTATION_SCALE: Scale = { label: 28, body: 32, big: 96, title: 36 };
export const ALL_SCALE: Scale = { label: 22, body: 24, big: 60, title: 28 };

export const MotionContext = createContext(true);

export function useMotion() {
  return useContext(MotionContext);
}

export function growX(motion: boolean) {
  return motion ? { animation: "tv-growx .8s ease-out", transformOrigin: "left center" } : {};
}

export function growY(motion: boolean) {
  return motion ? { animation: "tv-growy .8s ease-out", transformOrigin: "center bottom" } : {};
}

export function fadeIn(motion: boolean) {
  return motion ? { animation: "tv-fade .5s ease" } : {};
}

export const fmt = (value: number | null) => (value === null ? "-" : value.toLocaleString("ko-KR"));

export function won(value: number | null): string {
  if (value === null) return "-";
  const sign = value < 0 ? "−" : "";
  const abs = Math.abs(value);
  if (abs >= 1_000_000) return `${sign}${Math.round(abs / 10_000).toLocaleString("ko-KR")}만원`;
  if (abs >= 10_000) return `${sign}${(Math.round(abs / 1000) / 10).toLocaleString("ko-KR")}만원`;
  return `${sign}${abs.toLocaleString("ko-KR")}원`;
}

export function monthLabel(month: string) {
  return `${Number(month.slice(5, 7))}월`;
}

export function dayLabel(day: string) {
  return `${Number(day.slice(5, 7))}/${Number(day.slice(8, 10))}`;
}
