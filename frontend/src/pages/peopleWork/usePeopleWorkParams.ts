import type { PeopleWorkTool } from "../../api/peopleWork";
import { useParamWriter } from "../../useParamWriter";
import { parseSort, parseWorkTool, type WorkSort } from "./work";

export function usePeopleWorkParams() {
  const { params, write } = useParamWriter();
  return {
    tool: parseWorkTool(params.get("tool")),
    sort: parseSort(params.get("sort")),
    query: params.get("q") ?? "",
    setTool: (next: PeopleWorkTool) => write({ tool: next === "all" ? null : next }),
    setSort: (next: WorkSort) => write({ sort: next === "activity" ? null : next }),
    setQuery: (next: string) => write({ q: next }),
  };
}
