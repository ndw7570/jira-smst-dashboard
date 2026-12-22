import { createContext, useContext } from "react";
import type { TvToolKey } from "../api/tv";
import { palette, tv } from "../styles/tokens";

export const STAGE_W = tv.stageWidth;
export const STAGE_H = tv.stageHeight;
export const SAFE = tv.safe;
export const STALE_MS = tv.staleMs;

export const C = palette.tv;

export const TOOL_COLOR: Record<TvToolKey, string> = { jira: C.jira, smartsheet: C.ss };
export const TOOL_LABEL: Record<TvToolKey, string> = { jira: "Jira", smartsheet: "Smartsheet" };
export const TOOLS: TvToolKey[] = ["jira", "smartsheet"];

export interface Scale {
  label: number;
  body: number;
  big: number;
  title: number;
}

export const ROTATION_SCALE: Scale = tv.rotation;
export const ALL_SCALE: Scale = tv.all;
export const SUB_BIG = tv.rotation.sub;
export const ALL_MID = tv.all.mid;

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
