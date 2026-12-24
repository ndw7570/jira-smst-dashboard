import type { ReclaimReason, ReclaimedAccount } from "./api/dashboard";
import { shortStamp } from "./lib/format";
import { addDays, periodDays } from "./period/period";

export function pctHalfUp(part: number, whole: number): number {
  if (whole === 0) return 0;
  return Math.floor((part * 200 + whole) / (whole * 2));
}

export function md(day: string): string {
  return day.slice(5, 10);
}

export type Covered = Record<"jira" | "smartsheet", number | null>;

export function prevTag(covered: number): string {
  return covered === 0 ? "직전 기록 없음" : `직전 ${covered}일`;
}

export function shortestCovered(covered: Covered): number | null {
  const known = Object.values(covered).filter((days): days is number => days !== null);
  return known.length ? Math.min(...known) : null;
}

export function mdDot(day: string): string {
  return md(day).replace("-", ".");
}

export function dayDot(day: string, today: string): string {
  if (day.slice(0, 4) === today.slice(0, 4)) return mdDot(day);
  return `${day.slice(2, 4)}.${mdDot(day)}`;
}

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];

export function dayKo(day: string): string {
  const [, month, date] = day.split("-");
  return `${Number(month)}월 ${Number(date)}일`;
}

export function weekdayKo(day: string): string {
  return WEEKDAYS[new Date(`${day}T00:00:00Z`).getUTCDay()];
}

export function agoText(days: number | null): string {
  if (days === null) return "활동 없음";
  return days === 0 ? "오늘" : `${days}일 전`;
}

export function daysAgo(day: string | null, end: string): string {
  if (day === null) return agoText(null);
  return agoText(periodDays(day, end) - 1);
}

export function reclaimDay(item: ReclaimedAccount): string {
  if (item.changed_at !== null) return shortStamp(Date.parse(item.changed_at));
  if (item.day === null) return "-";
  if (item.prev_day === null || addDays(item.prev_day, 1) === item.day) return md(item.day);
  return `${md(addDays(item.prev_day, 1))} ~ ${md(item.day)} 사이`;
}

const REASON_KO: Record<ReclaimReason, string> = {
  deleted: "삭제",
  inactive: "비활성화",
  reactivated: "다시 활성",
  unassigned: "배정 해제",
  declined: "초대 거절",
  seat_changed: "계정 종류 변경",
  permission: "권한 변경",
  other: "기타",
};

export function reasonKo(reason: ReclaimReason | null): string {
  return reason === null ? "-" : REASON_KO[reason];
}

export function fmtNum(value: number | null): string {
  return value === null ? "-" : value.toLocaleString("ko-KR");
}
