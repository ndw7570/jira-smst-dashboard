import type { PeopleWorkTool, WorkPerson, WorkUnit } from "../../api/peopleWork";
import { periodLabel, type Preset } from "../../period/period";

export type WorkSortColumn = "projects" | "tasks" | "start" | "end" | "overdue" | "stages" | "activity" | "last";

export interface WorkSort {
  column: WorkSortColumn;
  direction: "asc" | "desc";
}

export const DEFAULT_WORK_SORT: WorkSort = { column: "activity", direction: "desc" };

export const TOOLS: [PeopleWorkTool, string][] = [
  ["all", "전체"],
  ["jira", "Jira"],
  ["smartsheet", "Smartsheet"],
];

const SORT_VALUE: Record<WorkSortColumn, (person: WorkPerson) => number | string | null> = {
  projects: (person) => person.unit_count,
  tasks: (person) => person.task_total,
  start: (person) => person.start_date,
  end: (person) => person.end_date,
  overdue: (person) => person.overdue,
  stages: (person) => person.rate,
  activity: (person) => person.activity,
  last: (person) => person.last_activity_day,
};

function isSortColumn(value: string): value is WorkSortColumn {
  return value in SORT_VALUE;
}

export function parseSort(value: string | null): WorkSort {
  const [column, direction] = (value ?? "").split(":");
  if (!isSortColumn(column) || (direction !== "asc" && direction !== "desc")) return DEFAULT_WORK_SORT;
  return { column, direction };
}

export function formatSort(sort: WorkSort): string | null {
  const isDefault = sort.column === DEFAULT_WORK_SORT.column && sort.direction === DEFAULT_WORK_SORT.direction;
  return isDefault ? null : `${sort.column}:${sort.direction}`;
}

export function nextWorkSort(current: WorkSort, column: WorkSortColumn): WorkSort {
  if (current.column !== column) return { column, direction: "asc" };
  return { column, direction: current.direction === "asc" ? "desc" : "asc" };
}

export function parseWorkTool(value: string | null): PeopleWorkTool {
  return TOOLS.find(([key]) => key === value)?.[0] ?? "all";
}

export function sortWork(people: WorkPerson[], sort: WorkSort): WorkPerson[] {
  const value = SORT_VALUE[sort.column];
  const sign = sort.direction === "asc" ? 1 : -1;
  return [...people].sort((a, b) => {
    const left = value(a);
    const right = value(b);
    if (left === null || right === null) return left === right ? 0 : left === null ? 1 : -1;
    if (left === right) return 0;
    return (left < right ? -1 : 1) * sign;
  });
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
