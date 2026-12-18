import type { Person, PersonTool } from "../api/dashboard";

export type PersonFilter = "all" | "idle" | "used";
export type SortColumn = "js" | "jl" | "jc" | "name" | "ss" | "sl" | "sc";
export type SortDirection = "asc" | "desc";

export const SORT_COLUMNS: SortColumn[] = ["js", "jl", "jc", "name", "ss", "sl", "sc"];

export interface SortState {
  column: SortColumn;
  direction: SortDirection;
}

export function parseFilter(value: string | null): PersonFilter {
  return value === "idle" || value === "used" ? value : "all";
}

export function parseSort(value: string | null): SortState | null {
  if (value === null) return null;
  const [column, direction] = value.split(":");
  if (!SORT_COLUMNS.includes(column as SortColumn)) return null;
  if (direction !== "asc" && direction !== "desc") return null;
  return { column: column as SortColumn, direction };
}

export function formatSort(sort: SortState | null): string | null {
  return sort === null ? null : `${sort.column}:${sort.direction}`;
}

export function nextSort(current: SortState | null, column: SortColumn): SortState | null {
  if (current === null || current.column !== column) return { column, direction: "asc" };
  return current.direction === "asc" ? { column, direction: "desc" } : null;
}

function tools(person: Person): PersonTool[] {
  return [person.j, person.s].filter((tool): tool is PersonTool => tool !== null);
}

export function matchesFilter(person: Person, filter: PersonFilter): boolean {
  if (filter === "all") return true;
  return tools(person).some((tool) => tool.used === (filter === "used"));
}

export function filterCounts(persons: Person[]): Record<PersonFilter, number> {
  return {
    all: persons.length,
    idle: persons.filter((person) => matchesFilter(person, "idle")).length,
    used: persons.filter((person) => matchesFilter(person, "used")).length,
  };
}

export function filterPersons(persons: Person[], filter: PersonFilter, query: string): Person[] {
  const needle = query.trim().toLowerCase();
  return persons.filter((person) => {
    if (!matchesFilter(person, filter)) return false;
    if (needle === "") return true;
    return person.name.toLowerCase().includes(needle) || person.email.toLowerCase().includes(needle);
  });
}

function toolValue(tool: PersonTool | null, kind: "status" | "last" | "count"): number | string | null {
  if (tool === null) return null;
  if (kind === "status") return tool.used ? 1 : 0;
  if (kind === "last") return tool.last;
  return tool.count;
}

function valueOf(person: Person, column: SortColumn): number | string | null {
  switch (column) {
    case "name":
      return person.name;
    case "js":
      return toolValue(person.j, "status");
    case "jl":
      return toolValue(person.j, "last");
    case "jc":
      return toolValue(person.j, "count");
    case "ss":
      return toolValue(person.s, "status");
    case "sl":
      return toolValue(person.s, "last");
    case "sc":
      return toolValue(person.s, "count");
  }
}

function compareValues(a: number | string, b: number | string): number {
  if (typeof a === "number" && typeof b === "number") return a - b;
  return String(a).localeCompare(String(b), "ko");
}

export function sortPersons(persons: Person[], sort: SortState | null): Person[] {
  if (sort === null) return persons;
  const sign = sort.direction === "asc" ? 1 : -1;
  return [...persons].sort((a, b) => {
    const left = valueOf(a, sort.column);
    const right = valueOf(b, sort.column);
    if (left === null && right !== null) return 1;
    if (left !== null && right === null) return -1;
    if (left !== null && right !== null) {
      const result = compareValues(left, right);
      if (result !== 0) return result * sign;
    }
    return a.name.localeCompare(b.name, "ko");
  });
}
