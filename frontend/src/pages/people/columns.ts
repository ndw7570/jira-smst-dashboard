import type { SortColumn, ToolChoice } from "../../people/filter";

export const COLUMN_LABEL: Record<SortColumn, string> = {
  js: "상태",
  jl: "최근 활동",
  jc: "활동 티켓",
  name: "이름",
  ss: "상태",
  sl: "최근 활동",
  sc: "활동 행",
};

const JIRA_COLUMNS: SortColumn[] = ["js", "jl", "jc"];

const COUNT_COLUMNS: SortColumn[] = ["jc", "sc"];

export const NAME_AXIS = "border-x-2 border-x-line-strong text-center";

export const NAME_HEAD = "bg-surface-2";

export const NAME_WIDTH = "w-[180px]";

const BOTH_WIDTH: Record<"status" | "last" | "count", string> = {
  status: "w-[14.76%]",
  last: "w-[14.76%]",
  count: "w-[12.3%]",
};

const ONE_TOOL_WIDTH: Record<"status" | "last" | "count", string> = {
  status: "w-[29.5%]",
  last: "w-[29.5%]",
  count: "w-[24.6%]",
};

const COLUMN_KIND: Record<Exclude<SortColumn, "name">, "status" | "last" | "count"> = {
  js: "status",
  jl: "last",
  jc: "count",
  ss: "status",
  sl: "last",
  sc: "count",
};

export function columnWidth(column: SortColumn, tool: ToolChoice): string {
  if (column === "name") return NAME_WIDTH;
  return (tool === "both" ? BOTH_WIDTH : ONE_TOOL_WIDTH)[COLUMN_KIND[column]];
}

export const TABLE_MAX = "mx-auto max-w-[1100px]";

export function columnClass(column: SortColumn, mirrored: boolean): string {
  if (COUNT_COLUMNS.includes(column)) return "text-right";
  if (!mirrored) return "";
  if (column === "name") return NAME_AXIS;
  return JIRA_COLUMNS.includes(column) ? "text-right" : "text-left";
}
