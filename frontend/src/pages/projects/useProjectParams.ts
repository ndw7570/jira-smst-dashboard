import {
  formatProjectSort,
  nextProjectSort,
  parseProjectFilter,
  parseProjectSort,
  parseProjectTool,
  type ProjectColumn,
  type ProjectFilter,
  type ProjectTool,
} from "../../projects/rows";
import { useParamWriter } from "../../useParamWriter";

export function projectView(params: URLSearchParams) {
  const tool = parseProjectTool(params.get("tool"));
  return {
    tool,
    filter: parseProjectFilter(params.get("f")),
    query: params.get("q") ?? "",
    sort: parseProjectSort(params.get("sort"), tool),
  };
}

export function useProjectParams() {
  const { params, write } = useParamWriter();
  const { tool, filter, query, sort } = projectView(params);

  return {
    tool,
    filter,
    query,
    sort,
    setTool: (next: ProjectTool) =>
      write({ tool: next === "j" ? null : next, sort: formatProjectSort(parseProjectSort(formatProjectSort(sort), next)) }),
    setFilter: (next: ProjectFilter) => write({ f: next === "all" ? null : next }),
    setQuery: (next: string) => write({ q: next }),
    toggleSort: (column: ProjectColumn) => write({ sort: formatProjectSort(nextProjectSort(sort, column)) }),
  };
}
