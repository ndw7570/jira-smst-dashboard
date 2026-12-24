import type { PeopleWorkTool } from "../../api/peopleWork";
import { useParamWriter } from "../../useParamWriter";
import { formatSort, nextWorkSort, parseSort, parseWorkTool, type WorkSortColumn } from "./work";

const HIDE_IDLE = "idle";

export function usePeopleWorkParams() {
  const { params, write } = useParamWriter();
  const sort = parseSort(params.get("sort"));
  return {
    tool: parseWorkTool(params.get("tool")),
    sort,
    query: params.get("q") ?? "",
    hide: params.get("hide") === HIDE_IDLE,
    setTool: (next: PeopleWorkTool) => write({ tool: next === "all" ? null : next }),
    toggleSort: (column: WorkSortColumn) => write({ sort: formatSort(nextWorkSort(sort, column)) }),
    setQuery: (next: string) => write({ q: next }),
    setHide: (next: boolean) => write({ hide: next ? HIDE_IDLE : null }),
  };
}
