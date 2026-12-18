import {
  formatSort,
  nextSort,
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
    query: params.get("q") ?? "",
    sort: shownSort(parseSort(params.get("sort")), tool),
  };
}

export function usePeopleParams() {
  const { params, write } = useParamWriter();
  const { tool, filter, query, sort } = peopleView(params);

  return {
    tool,
    filter,
    query,
    sort,
    setTool: (next: ToolChoice) =>
      write({ tool: next === "both" ? null : next, sort: formatSort(shownSort(sort, next)) }),
    setFilter: (next: PersonFilter) => write({ f: next === "all" ? null : next }),
    setQuery: (next: string) => write({ q: next }),
    toggleSort: (column: SortColumn) => write({ sort: formatSort(nextSort(sort, column)) }),
  };
}
