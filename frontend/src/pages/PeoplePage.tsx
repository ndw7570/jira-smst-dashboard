import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useDashboard } from "../api/dashboard";
import { ErrorBox } from "../components/ErrorBox";
import { Legend } from "../components/Legend";
import { PeopleTable } from "../components/PeopleTable";
import { DetailSheet } from "../components/PersonDetail";
import { FILTER_LABEL, rememberPeopleView } from "../peopleView";
import { useLayout } from "../useLayout";
import {
  FILTERS,
  SORT_KEYS,
  filterCounts,
  peopleRows,
  type Filter,
  type PeopleSort,
  type SortKey,
} from "../view/people";
import styles from "./PeoplePage.module.css";

function parseFilter(value: string | null): Filter {
  return (FILTERS as readonly string[]).includes(value ?? "") ? (value as Filter) : "all";
}

function parseSort(value: string | null): PeopleSort | null {
  if (!value) return null;
  const [key, direction] = value.split(":");
  if (direction !== "asc" && direction !== "desc") return null;
  return (SORT_KEYS as readonly string[]).includes(key ?? "")
    ? { k: key as SortKey, dir: direction === "desc" ? -1 : 1 }
    : null;
}

const formatSort = (sort: PeopleSort) => `${sort.k}:${sort.dir === -1 ? "desc" : "asc"}`;

function reasonOf(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

interface Changes {
  f?: Filter;
  q?: string;
  sort?: PeopleSort | null;
}

export function PeoplePage() {
  const dashboard = useDashboard();
  const layout = useLayout();
  const [params, setParams] = useSearchParams();
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  const [sheetKey, setSheetKey] = useState<string | null>(null);

  const f = parseFilter(params.get("f"));
  const q = params.get("q") ?? "";
  const sort = parseSort(params.get("sort"));
  const sortKey = sort?.k;
  const sortDir = sort?.dir;
  const data = dashboard.data;

  if (layout !== "mobile" && sheetKey !== null) setSheetKey(null);

  useEffect(() => {
    rememberPeopleView({ f, q, sort: sortKey && sortDir ? { k: sortKey, dir: sortDir } : null });
  }, [f, q, sortKey, sortDir]);

  const everyone = useMemo(() => (data ? peopleRows(data.R, { f: "all", q: "", sort: null }) : []), [data]);
  const rows = useMemo(
    () => (data ? peopleRows(data.R, { f, q, sort: sortKey && sortDir ? { k: sortKey, dir: sortDir } : null }) : []),
    [data, f, q, sortKey, sortDir],
  );

  function update(changes: Changes, replace: boolean) {
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        const set = (name: string, value: string) => (value ? next.set(name, value) : next.delete(name));
        if (changes.f !== undefined) set("f", changes.f === "all" ? "" : changes.f);
        if (changes.q !== undefined) set("q", changes.q);
        if (changes.sort !== undefined) set("sort", changes.sort ? formatSort(changes.sort) : "");
        return next;
      },
      { replace },
    );
  }

  function cycleSort(key: SortKey) {
    if (sort?.k !== key) update({ sort: { k: key, dir: 1 } }, false);
    else if (sort.dir === 1) update({ sort: { k: key, dir: -1 } }, false);
    else update({ sort: null }, false);
  }

  function toggle(key: string) {
    if (layout === "mobile") {
      setSheetKey(key);
      return;
    }
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  if (dashboard.isError && !data) {
    return (
      <div className={styles.page}>
        <h2>사람별 현황</h2>
        <ErrorBox reason={reasonOf(dashboard.error)} />
      </div>
    );
  }

  if (data && data.J.error && data.S.error) {
    return (
      <div className={styles.page}>
        <h2>사람별 현황</h2>
        <ErrorBox reason="두 도구 모두 조회 실패" />
      </div>
    );
  }

  const counts = data ? filterCounts(data.R) : null;
  const allOpen = everyone.length > 0 && everyone.every((row) => expanded.has(row.key));
  const sheetRow = sheetKey === null ? undefined : everyone.find((row) => row.key === sheetKey);
  const shownOpen = layout === "mobile" ? new Set(sheetKey === null ? [] : [sheetKey]) : expanded;

  return (
    <div className={styles.page}>
      <div className={styles.head}>
        <h2>사람별 현황</h2>
        <p>Jira · Smartsheet 사용 상태를 사람 기준으로 봅니다.</p>
      </div>
      <Legend />
      <div className={styles.controls}>
        <div role="group" aria-label="상태 필터" className={styles.chips}>
          {FILTERS.map((filter) => (
            <button
              key={filter}
              type="button"
              className={styles.chip}
              aria-pressed={f === filter}
              onClick={() => update({ f: filter }, false)}
            >
              {FILTER_LABEL[filter]} {counts ? counts[filter] : "-"}
            </button>
          ))}
          {layout !== "mobile" ? (
            <button
              type="button"
              className={styles.chip}
              onClick={() => setExpanded(allOpen ? new Set() : new Set(everyone.map((row) => row.key)))}
            >
              {allOpen ? "참여 프로젝트 모두 접기" : "참여 프로젝트 모두 펼치기"}
            </button>
          ) : null}
          {sort ? (
            <button type="button" className={styles.chip} onClick={() => update({ sort: null }, false)}>
              정렬 초기화
            </button>
          ) : null}
        </div>
        <input
          type="search"
          className={styles.search}
          placeholder="이름 · 이메일 검색"
          aria-label="이름 또는 이메일 검색"
          value={q}
          onChange={(event) => update({ q: event.target.value }, true)}
        />
      </div>
      {data ? (
        <PeopleTable rows={rows} sort={sort} layout={layout} expanded={shownOpen} onSort={cycleSort} onToggle={toggle} />
      ) : (
        <p className={styles.loading}>불러오는 중</p>
      )}
      {sheetRow && layout === "mobile" ? <DetailSheet row={sheetRow} onClose={() => setSheetKey(null)} /> : null}
    </div>
  );
}
