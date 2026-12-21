import { useState } from "react";
import { useDashboard, type Person } from "../api/dashboard";
import { ErrorBox } from "../components/ErrorBox";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { SegmentedControl, SegmentedItem } from "../components/ui/SegmentedControl";
import { Table, TableBody, TableCell, TableHead, TableHeaderCell, TableRoot, TableRow } from "../components/ui/Table";
import { fmtNum } from "../format";
import { cx, focusRing } from "../lib/cx";
import {
  CELL_LABELS,
  cellOf,
  filterCounts,
  filterPersons,
  sortPersons,
  toolColumns,
  type CellKey,
  type PersonFilter,
  type SortColumn,
  type ToolChoice,
} from "../people/filter";
import { usePeriod } from "../period/usePeriod";
import { PersonRow } from "./people/PersonRow";
import { ToolHeads } from "./people/ToolHeads";
import { usePeopleParams } from "./people/usePeopleParams";

const FILTERS: [PersonFilter, string][] = [
  ["all", "전체"],
  ["idle", "미사용"],
  ["used", "사용"],
];

const TOOLS: [ToolChoice, string][] = [
  ["both", "두 도구"],
  ["j", "Jira"],
  ["s", "Smartsheet"],
];

const COLUMNS: { key: SortColumn; label: string }[] = [
  { key: "js", label: "상태" },
  { key: "jl", label: "최근 활동" },
  { key: "jc", label: "활동 티켓" },
  { key: "name", label: "이름" },
  { key: "ss", label: "상태" },
  { key: "sl", label: "최근 활동" },
  { key: "sc", label: "활동 행" },
];

const personKey = (person: Person) => person.email;

function CellChip({ cell, count, onClear }: { cell: CellKey; count: number; onClear: () => void }) {
  return (
    <div role="group" aria-label="개요 칸" className="inline-flex items-center gap-2 rounded-lg bg-surface-2 py-1 pr-1 pl-3 text-sm">
      <span>
        개요 칸 · {CELL_LABELS[cell]} · <span className="num">{fmtNum(count)}</span>명
      </span>
      <button
        type="button"
        aria-label="개요 칸 해제"
        onClick={onClear}
        className={cx("rounded-md px-2 text-ink-2 hover:text-ink", focusRing)}
      >
        ×
      </button>
    </div>
  );
}

function reasonOf(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

export function PeoplePage() {
  const { from, to } = usePeriod();
  const dashboard = useDashboard({ from, to });
  const { tool, filter, cell, query, sort, setTool, setFilter, setQuery, toggleSort, clearCell } = usePeopleParams();
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const data = dashboard.data;

  if (data === undefined) {
    return (
      <section className="flex flex-col gap-4">
        <h2 className="text-xl font-semibold">사람별 현황</h2>
        {dashboard.isError ? (
          <ErrorBox reason={reasonOf(dashboard.error)} />
        ) : (
          <p className="text-sm text-ink-3">불러오는 중</p>
        )}
      </section>
    );
  }

  const counts = filterCounts(data.persons, tool);
  const idleAccounts = tool === "both" ? null : (data.tools[tool === "j" ? "jira" : "smartsheet"]?.unused ?? null);
  const idleAccountsShown = idleAccounts !== null && idleAccounts !== counts.idle ? idleAccounts : null;
  const rows = sortPersons(filterPersons(data.persons, filter, query, tool, cell), sort);
  const shown = toolColumns(tool);
  const columns = COLUMNS.filter((column) => shown.includes(column.key));
  const allOpen = rows.length > 0 && rows.every((person) => expanded.has(personKey(person)));

  const toggle = (person: Person) =>
    setExpanded((current) => {
      const next = new Set(current);
      const key = personKey(person);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const toggleAll = () =>
    setExpanded((current) => {
      const next = new Set(current);
      for (const person of rows) {
        if (allOpen) next.delete(personKey(person));
        else next.add(personKey(person));
      }
      return next;
    });

  const ariaSort = (column: SortColumn) =>
    sort?.column === column ? (sort.direction === "asc" ? "ascending" : "descending") : "none";
  const arrow = (column: SortColumn) => (sort?.column === column ? (sort.direction === "asc" ? " ▲" : " ▼") : "");

  return (
    <section className="flex min-w-0 flex-col gap-4">
      <h2 className="text-xl font-semibold">사람별 현황</h2>
      <div className="flex flex-wrap items-center gap-3">
        {cell === null ? (
          <SegmentedControl role="group" aria-label="상태 필터">
            {FILTERS.map(([key, label]) => (
              <SegmentedItem key={key} pressed={filter === key} onClick={() => setFilter(key)}>
                {label} <span className="num">{counts[key]}</span>
                {key === "idle" && idleAccountsShown !== null && (
                  <>
                    명 · 계정 <span className="num">{fmtNum(idleAccountsShown)}</span>
                  </>
                )}
              </SegmentedItem>
            ))}
          </SegmentedControl>
        ) : (
          <CellChip
            cell={cell}
            count={data.persons.filter((person) => cellOf(person) === cell).length}
            onClear={clearCell}
          />
        )}
        <SegmentedControl role="group" aria-label="도구">
          {TOOLS.map(([key, label]) => (
            <SegmentedItem key={key} pressed={tool === key} onClick={() => setTool(key)}>
              {label}
            </SegmentedItem>
          ))}
        </SegmentedControl>
        <input
          type="search"
          aria-label="이름 · 이메일 검색"
          placeholder="이름 · 이메일 검색"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          className="min-w-48 rounded-md border border-line-strong bg-surface px-3 py-1.5 text-sm"
        />
        <Button className="ml-auto" onClick={toggleAll} disabled={rows.length === 0}>
          {allOpen ? "모두 접기" : "모두 펼치기"}
        </Button>
      </div>
      <Card className="p-0">
        <TableRoot>
          <Table>
            <TableHead>
              <ToolHeads tool={tool} />
              <TableRow>
                {columns.map((column) => (
                  <TableHeaderCell
                    key={column.key}
                    aria-sort={ariaSort(column.key)}
                    className={cx(column.key === "jc" || column.key === "sc" ? "text-right" : "")}
                  >
                    <button
                      type="button"
                      onClick={() => toggleSort(column.key)}
                      className="font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                    >
                      {column.label}
                      <span aria-hidden="true">{arrow(column.key)}</span>
                    </button>
                  </TableHeaderCell>
                ))}
              </TableRow>
            </TableHead>
            <TableBody>
              {rows.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={columns.length} className="py-8 text-center text-ink-3">
                    해당 인원 없음
                  </TableCell>
                </TableRow>
              ) : (
                rows.map((person) => (
                  <PersonRow
                    key={personKey(person)}
                    person={person}
                    end={data.period.to}
                    tool={tool}
                    open={expanded.has(personKey(person))}
                    onToggle={() => toggle(person)}
                  />
                ))
              )}
            </TableBody>
          </Table>
        </TableRoot>
      </Card>
    </section>
  );
}
