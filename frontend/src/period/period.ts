export interface Range {
  from: string;
  to: string;
}

export type Preset = 7 | 30;

const DAY_MS = 86_400_000;
const KST_MS = 9 * 3_600_000;
const isoPattern = /^\d{4}-\d{2}-\d{2}$/;

function dayMs(day: string) {
  return Date.parse(`${day}T00:00:00Z`);
}

export function isIsoDay(value: string) {
  if (!isoPattern.test(value)) return false;
  const ms = dayMs(value);
  return !Number.isNaN(ms) && new Date(ms).toISOString().slice(0, 10) === value;
}

export function addDays(day: string, days: number) {
  return new Date(dayMs(day) + days * DAY_MS).toISOString().slice(0, 10);
}

export function todayKst(now: Date = new Date()) {
  return new Date(now.getTime() + KST_MS).toISOString().slice(0, 10);
}

export function presetRange(days: Preset, today: string): Range {
  return { from: addDays(today, -(days - 1)), to: today };
}

export function periodDays(from: string, to: string) {
  return Math.round((dayMs(to) - dayMs(from)) / DAY_MS) + 1;
}

export function presetOf(range: Range, today: string): Preset | null {
  if (range.to !== today) return null;
  const days = periodDays(range.from, range.to);
  return days === 7 || days === 30 ? days : null;
}

export function validRange(from: string, to: string, today: string, maxDays: number): string | null {
  if (!isIsoDay(from) || !isIsoDay(to)) return "날짜는 YYYY-MM-DD 로 적어 주세요";
  if (from > to) return "시작일이 종료일보다 늦습니다";
  if (to > today) return "오늘 이후 날짜는 고를 수 없습니다";
  if (periodDays(from, to) > maxDays) return `최대 ${maxDays}일까지 고를 수 있습니다`;
  return null;
}

const shortDay = (day: string) => day.slice(5).replace("-", ".");

export function periodLabel(from: string, to: string) {
  return `${shortDay(from)} - ${shortDay(to)}`;
}
