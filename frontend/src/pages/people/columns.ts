import type { BarColumn, SortColumn, TableColumn, ToolChoice } from "../../people/filter";

export const COLUMN_LABEL: Record<SortColumn, string> = {
  js: "상태",
  jl: "최근 활동",
  jc: "활동 티켓",
  name: "이름",
  ss: "상태",
  sl: "최근 활동",
  sc: "활동 행",
};

export const BAR_LABEL: Record<BarColumn, string> = { jb: "활동 (티켓)", sb: "활동 (행)" };

export const COUNT_LABEL = "건수";

export const COUNT_NAME: Partial<Record<SortColumn, string>> = { jc: "Jira 건수", sc: "Smartsheet 건수" };

export function isBar(column: TableColumn): column is BarColumn {
  return column === "jb" || column === "sb";
}

const COUNT_COLUMNS: SortColumn[] = ["jc", "sc"];

export const NAME_AXIS = "border-x-2 border-x-line-strong text-center";

export const NAME_HEAD = "bg-surface-2";

export const NAME_WIDTH = "w-[180px]";

const BAR_NAME_WIDTH = "w-[170px]";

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

const BAR_LAYOUT_WIDTH: Record<"status" | "last" | "count", string> = {
  status: "w-[92px]",
  last: "w-[96px]",
  count: "w-[72px]",
};

const COLUMN_KIND: Record<Exclude<SortColumn, "name">, "status" | "last" | "count"> = {
  js: "status",
  jl: "last",
  jc: "count",
  ss: "status",
  sl: "last",
  sc: "count",
};

export function columnWidth(column: TableColumn, tool: ToolChoice, bars: boolean): string | undefined {
  if (isBar(column)) return undefined;
  if (column === "name") return bars ? BAR_NAME_WIDTH : NAME_WIDTH;
  if (bars) return BAR_LAYOUT_WIDTH[COLUMN_KIND[column]];
  return (tool === "both" ? BOTH_WIDTH : ONE_TOOL_WIDTH)[COLUMN_KIND[column]];
}

const MIRRORED_PLACE: Record<Exclude<SortColumn, "name">, string> = {
  js: "text-left",
  jl: "text-right",
  jc: "text-right",
  sc: "text-left",
  sl: "text-left",
  ss: "text-right",
};

export function columnClass(column: SortColumn, mirrored: boolean): string {
  if (!mirrored) return COUNT_COLUMNS.includes(column) ? "text-right" : "";
  if (column === "name") return NAME_AXIS;
  return MIRRORED_PLACE[column];
}
