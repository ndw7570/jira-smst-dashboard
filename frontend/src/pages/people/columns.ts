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

const COUNT_COLUMNS: SortColumn[] = ["jc", "sc"];

export const NAME_AXIS = "border-x-2 border-x-line-strong text-center";

export const NAME_HEAD = "bg-surface-2";

export const NAME_WIDTH = "w-[180px]";

export function columnClass(column: SortColumn, mirrored: boolean): string {
  if (COUNT_COLUMNS.includes(column)) return "text-right";
  if (!mirrored) return "";
  if (column === "name") return NAME_AXIS;
  return JIRA_COLUMNS.includes(column) ? "text-right" : "text-left";
}
