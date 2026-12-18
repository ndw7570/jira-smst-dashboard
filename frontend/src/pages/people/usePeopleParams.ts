import { useCallback } from "react";
import { useSearchParams } from "react-router-dom";
import { formatSort, nextSort, parseFilter, parseSort, type PersonFilter, type SortColumn } from "../../people/filter";

export function usePeopleParams() {
  const [params, setParams] = useSearchParams();
  const filter = parseFilter(params.get("f"));
  const query = params.get("q") ?? "";
  const sort = parseSort(params.get("sort"));

  const write = useCallback(
    (key: string, value: string | null) =>
      setParams(
        (current) => {
          const updated = new URLSearchParams(current);
          if (value === null || value === "") updated.delete(key);
          else updated.set(key, value);
          return updated;
        },
        { replace: true },
      ),
    [setParams],
  );

  return {
    filter,
    query,
    sort,
    setFilter: (next: PersonFilter) => write("f", next === "all" ? null : next),
    setQuery: (next: string) => write("q", next),
    toggleSort: (column: SortColumn) => write("sort", formatSort(nextSort(sort, column))),
  };
}
