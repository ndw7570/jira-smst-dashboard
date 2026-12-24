import type { PeopleWorkTool, WorkPerson, WorkUnit } from "../../api/peopleWork";
import { periodLabel, type Preset } from "../../period/period";

export type WorkSort = "activity" | "tasks" | "rate" | "overdue";

export const SORTS: [WorkSort, string][] = [
  ["activity", "활동 많은 순"],
  ["tasks", "맡은 작업 많은 순"],
  ["rate", "완료율 높은 순"],
  ["overdue", "기한 지난 작업 많은 순"],
];

export const TOOLS: [PeopleWorkTool, string][] = [
  ["all", "전체"],
  ["jira", "Jira"],
  ["smartsheet", "Smartsheet"],
];

export function parseSort(value: string | null): WorkSort {
  return SORTS.find(([key]) => key === value)?.[0] ?? "activity";
}

export function parseWorkTool(value: string | null): PeopleWorkTool {
  return TOOLS.find(([key]) => key === value)?.[0] ?? "all";
}

const SORT_VALUE: Record<WorkSort, (person: WorkPerson) => number> = {
  activity: (person) => person.activity,
  tasks: (person) => person.task_total ?? -1,
  rate: (person) => person.rate ?? -1,
  overdue: (person) => person.overdue ?? -1,
};

export function sortWork(people: WorkPerson[], sort: WorkSort): WorkPerson[] {
  const value = SORT_VALUE[sort];
  return [...people].sort((a, b) => value(b) - value(a));
}

export function filterWork(people: WorkPerson[], query: string): WorkPerson[] {
  const needle = query.trim().toLowerCase();
  if (needle === "") return people;
  return people.filter((person) => person.name.toLowerCase().includes(needle) || person.email.toLowerCase().includes(needle));
}

export function hideIdle(people: WorkPerson[], hide: boolean): WorkPerson[] {
  if (!hide) return people;
  return people.filter((person) => person.activity > 0 || (person.task_total ?? 0) > 0);
}

export function unitsByActivity(units: WorkUnit[]): WorkUnit[] {
  return [...units].sort((a, b) => b.activity - a.activity);
}

const DAILY_LIMIT = 60;
const WEEK = 7;

export function sparkOf(daily: number[]): { weekly: boolean; bars: number[] } {
  if (daily.length <= DAILY_LIMIT) return { weekly: false, bars: daily };
  const bars: number[] = [];
  for (let start = 0; start < daily.length; start += WEEK) {
    bars.push(daily.slice(start, start + WEEK).reduce((sum, value) => sum + value, 0));
  }
  return { weekly: true, bars };
}

export function periodPhrase(from: string, to: string, preset: Preset | null): string {
  return preset === null ? periodLabel(from, to) : `최근 ${preset}일`;
}

export function rateText(rate: number | null): string {
  return rate === null ? "-" : `${rate}%`;
}

export function perActiveDay(activity: number, activeDays: number): string {
  return activeDays === 0 ? "0" : (activity / activeDays).toFixed(1);
}
