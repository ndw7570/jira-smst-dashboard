import type { Tool, UnitInfo } from "../api/dashboard";
import { agoText } from "../format";
import { periodDays } from "../period/period";

export type ProjectTool = "j" | "s";
export type ProjectFilter = "all" | "active" | "quiet";
export type ProjectColumn = "name" | "ws" | "owner" | "people" | "items" | "progress" | "last";
export type ProjectSortDirection = "asc" | "desc";

export interface ProjectSort {
  column: ProjectColumn;
  direction: ProjectSortDirection;
}

export interface ProjectRow {
  id: string;
  name: string;
  workspace: string | null;
  owner: string | null;
  progress: number | null;
  people: number;
  items: number;
  lastDays: number | null;
  quiet: boolean;
}

const TOOL_COLUMNS: Record<ProjectTool, ProjectColumn[]> = {
  j: ["name", "owner", "people", "items", "progress", "last"],
  s: ["name", "ws", "owner", "people", "items", "progress", "last"],
};

export function projectColumns(tool: ProjectTool): ProjectColumn[] {
  return TOOL_COLUMNS[tool];
}

export function parseProjectTool(value: string | null): ProjectTool {
  return value === "s" ? "s" : "j";
}

export function parseProjectFilter(value: string | null): ProjectFilter {
  return value === "active" || value === "quiet" ? value : "all";
}

export function parseProjectSort(value: string | null, tool: ProjectTool): ProjectSort | null {
  if (value === null) return null;
  const [column, direction] = value.split(":");
  if (!projectColumns(tool).includes(column as ProjectColumn)) return null;
  if (direction !== "asc" && direction !== "desc") return null;
  return { column: column as ProjectColumn, direction };
}

export function formatProjectSort(sort: ProjectSort | null): string | null {
  return sort === null ? null : `${sort.column}:${sort.direction}`;
}

export function nextProjectSort(current: ProjectSort | null, column: ProjectColumn): ProjectSort | null {
  if (current === null || current.column !== column) return { column, direction: "asc" };
  return current.direction === "asc" ? { column, direction: "desc" } : null;
}

function infoCells(kind: ProjectTool, info: Partial<UnitInfo>) {
  const progress = kind === "j" && info.progress ? Math.round((info.progress.done / info.progress.total) * 100) : null;
  return { owner: info.owner?.name ?? null, progress };
}

export function projectRows(tool: Tool, kind: ProjectTool, end: string): ProjectRow[] {
  const active =
    kind === "j"
      ? tool.tree.map((node) => ({ node, workspace: null }))
      : tool.tree.flatMap((workspace) => workspace.children.map((node) => ({ node, workspace: workspace.name })));
  return [
    ...active.map(({ node, workspace }) => ({
      id: node.id,
      name: node.name,
      workspace,
      ...infoCells(kind, node),
      people: node.people,
      items: node.value,
      lastDays: node.last_days,
      quiet: false,
    })),
    ...tool.quiet.map((unit) => ({
      id: unit.id,
      name: unit.name,
      workspace: unit.workspace,
      ...infoCells(kind, unit),
      people: 0,
      items: 0,
      lastDays: unit.last_day === null ? null : periodDays(unit.last_day, end) - 1,
      quiet: true,
    })),
  ];
}

export function lastText(row: ProjectRow): string {
  if (row.quiet && row.lastDays === null) return "기록 없음";
  return agoText(row.lastDays);
}

function matches(row: ProjectRow, filter: ProjectFilter): boolean {
  if (filter === "all") return true;
  return row.quiet === (filter === "quiet");
}

export function projectCounts(rows: ProjectRow[]): Record<ProjectFilter, number> {
  const count = (filter: ProjectFilter) => rows.filter((row) => matches(row, filter)).length;
  return { all: count("all"), active: count("active"), quiet: count("quiet") };
}

export function filterProjects(rows: ProjectRow[], filter: ProjectFilter, query: string): ProjectRow[] {
  const needle = query.trim().toLowerCase();
  return rows.filter((row) => matches(row, filter) && row.name.toLowerCase().includes(needle));
}

function valueOf(row: ProjectRow, column: ProjectColumn): number | string | null {
  switch (column) {
    case "name":
      return row.name;
    case "ws":
      return row.workspace;
    case "owner":
      return row.owner;
    case "progress":
      return row.progress;
    case "people":
      return row.people;
    case "items":
      return row.items;
    case "last":
      return row.lastDays === null ? null : -row.lastDays;
  }
}

function compareValues(a: number | string, b: number | string): number {
  if (typeof a === "number" && typeof b === "number") return a - b;
  return String(a).localeCompare(String(b), "ko");
}

const DEFAULT_SORT: ProjectSort = { column: "items", direction: "desc" };

export function sortProjects(rows: ProjectRow[], sort: ProjectSort | null): ProjectRow[] {
  const { column, direction } = sort ?? DEFAULT_SORT;
  const sign = direction === "asc" ? 1 : -1;
  return [...rows].sort((a, b) => {
    const left = valueOf(a, column);
    const right = valueOf(b, column);
    if (left === null && right !== null) return 1;
    if (left !== null && right === null) return -1;
    if (left !== null && right !== null) {
      const result = compareValues(left, right);
      if (result !== 0) return result * sign;
    }
    return a.name.localeCompare(b.name, "ko");
  });
}
