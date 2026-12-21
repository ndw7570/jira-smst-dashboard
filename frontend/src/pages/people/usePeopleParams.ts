import {
  formatSort,
  nextSort,
  parseCell,
  parseFilter,
  parseSort,
  parseTool,
  shownSort,
  type PersonFilter,
  type SortColumn,
  type ToolChoice,
} from "../../people/filter";
import { useParamWriter } from "../../useParamWriter";

export function peopleView(params: URLSearchParams) {
  const tool = parseTool(params.get("tool"));
  return {
    tool,
    filter: parseFilter(params.get("f")),
    cell: parseCell(params.get("cell")),
    query: params.get("q") ?? "",
    sort: shownSort(parseSort(params.get("sort")), tool),
  };
}

export function usePeopleParams() {
  const { params, write } = useParamWriter();
  const { tool, filter, cell, query, sort } = peopleView(params);

  return {
    tool,
    filter,
    cell,
    query,
    sort,
    setTool: (next: ToolChoice) =>
      write({ tool: next === "both" ? null : next, sort: formatSort(shownSort(sort, next)) }),
    setFilter: (next: PersonFilter) => write({ f: next === "all" ? null : next }),
    setQuery: (next: string) => write({ q: next }),
    clearCell: () => write({ cell: null, f: null }),
    toggleSort: (column: SortColumn) => write({ sort: formatSort(nextSort(sort, column)) }),
  };
}
