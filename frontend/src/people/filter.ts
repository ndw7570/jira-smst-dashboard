import type { Person, PersonTool } from "../api/dashboard";

export type PersonFilter = "all" | "idle" | "used";
export type ToolChoice = "both" | "j" | "s";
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

export function parseTool(value: string | null): ToolChoice {
  return value === "j" || value === "s" ? value : "both";
}

const TOOL_COLUMNS: Record<ToolChoice, SortColumn[]> = {
  both: SORT_COLUMNS,
  j: ["js", "jl", "jc", "name"],
  s: ["name", "ss", "sl", "sc"],
};

export function toolColumns(tool: ToolChoice): SortColumn[] {
  return TOOL_COLUMNS[tool];
}

const MIRRORED: SortColumn[] = ["js", "jl", "jc", "name", "sc", "sl", "ss"];
const NAME_FIRST: SortColumn[] = ["name", "js", "jl", "jc", "ss", "sl", "sc"];

export function isMirrored(tool: ToolChoice, wide: boolean): boolean {
  return tool === "both" && wide;
}

export function columnOrder(tool: ToolChoice, wide: boolean): SortColumn[] {
  const order = isMirrored(tool, wide) ? MIRRORED : NAME_FIRST;
  const shown = toolColumns(tool);
  return order.filter((column) => shown.includes(column));
}

export type BarColumn = "jb" | "sb";
export type TableColumn = SortColumn | BarColumn;

export function tableColumns(tool: ToolChoice, wide: boolean): TableColumn[] {
  const order = columnOrder(tool, wide);
  if (!wide) return order;
  if (tool === "j") return [...order, "jb"];
  if (tool === "s") return [...order, "sb"];
  return order.flatMap((column): TableColumn[] => (column === "jc" ? ["jc", "jb"] : column === "sc" ? ["sb", "sc"] : [column]));
}

export function shownSort(sort: SortState | null, tool: ToolChoice): SortState | null {
  return sort !== null && toolColumns(tool).includes(sort.column) ? sort : null;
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

function tools(person: Person, choice: ToolChoice): PersonTool[] {
  const chosen = choice === "j" ? [person.j] : choice === "s" ? [person.s] : [person.j, person.s];
  return chosen.filter((tool): tool is PersonTool => tool !== null);
}

function matchesFilter(person: Person, filter: PersonFilter, choice: ToolChoice): boolean {
  const accounts = tools(person, choice);
  if (choice !== "both" && accounts.length === 0) return false;
  if (filter === "all") return true;
  return accounts.some((tool) => tool.used === (filter === "used"));
}

export function filterCounts(persons: Person[], choice: ToolChoice = "both"): Record<PersonFilter, number> {
  const count = (filter: PersonFilter) => persons.filter((person) => matchesFilter(person, filter, choice)).length;
  return { all: count("all"), idle: count("idle"), used: count("used") };
}

export function filterPersons(persons: Person[], filter: PersonFilter, query: string, choice: ToolChoice = "both"): Person[] {
  const needle = query.trim().toLowerCase();
  return persons.filter((person) => {
    if (!matchesFilter(person, filter, choice)) return false;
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
