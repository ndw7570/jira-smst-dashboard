import type { SortColumn } from "../../people/filter";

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

export const NAME_AXIS = "bg-surface-2 border-x-2 border-x-line-strong text-center";

export function columnClass(column: SortColumn, mirrored: boolean): string {
  if (!mirrored) return column === "jc" || column === "sc" ? "text-right" : "";
  if (column === "name") return NAME_AXIS;
  return JIRA_COLUMNS.includes(column) ? "text-right" : "text-left";
}
