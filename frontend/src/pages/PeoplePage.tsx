import { useState } from "react";
import { useDashboard, type Person } from "../api/dashboard";
import { ErrorBox } from "../components/ErrorBox";
import { SearchInput } from "../components/SearchInput";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { SegmentedControl, SegmentedItem } from "../components/ui/SegmentedControl";
import { Table, TableBody, TableCell, TableHead, TableHeaderCell, TableRoot, TableRow } from "../components/ui/Table";
import {
  filterCounts,
  filterPersons,
  isMirrored,
  sortPersons,
  tableColumns,
  type PersonFilter,
  type SortColumn,
  type ToolChoice,
} from "../people/filter";
import { usePeriod } from "../period/usePeriod";
import { cx } from "../lib/cx";
import { useIsDesktop } from "../useLayout";
import { BarLegend } from "./people/BarLegend";
import { BAR_LABEL, COLUMN_LABEL, COUNT_LABEL, COUNT_NAME, columnClass, columnWidth, isBar, NAME_HEAD } from "./people/columns";
import { PersonRow, type BarScale, type BarScales } from "./people/PersonRow";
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

const personKey = (person: Person) => person.email;

const REFERENCE_PERCENT = 95;

function barScale(persons: Person[], side: "j" | "s"): BarScale | null {
  const counts = persons.flatMap((person) => {
    const tool = person[side];
    return tool === null ? [] : [tool.count];
  });
  if (counts.length === 0) return null;
  counts.sort((a, b) => a - b);
  const p95 = counts[Math.ceil((REFERENCE_PERCENT * counts.length) / 100) - 1];
  if (p95 > 0) return { value: p95, basis: "p95" };
  const max = counts[counts.length - 1];
  return max > 0 ? { value: max, basis: "max" } : null;
}

function reasonOf(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

export function PeoplePage() {
  const { from, to } = usePeriod();
  const dashboard = useDashboard({ from, to });
  const { tool, filter, query, sort, setTool, setFilter, setQuery, toggleSort } = usePeopleParams();
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const wide = useIsDesktop();
  const data = dashboard.data;

  if (data === undefined) {
    return (
      <section className="flex flex-col gap-4">
        <h2 className="text-xl font-semibold">이용자별 현황</h2>
        {dashboard.isError ? (
          <ErrorBox reason={reasonOf(dashboard.error)} />
        ) : (
          <p className="text-sm text-ink-3">불러오는 중</p>
        )}
      </section>
    );
  }

  const counts = filterCounts(data.persons, tool);
  const rows = sortPersons(filterPersons(data.persons, filter, query, tool), sort);
  const mirrored = isMirrored(tool, wide);
  const columns = tableColumns(tool, wide);
  const scales: BarScales = { j: barScale(data.persons, "j"), s: barScale(data.persons, "s") };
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
      <h2 className="text-xl font-semibold">이용자별 현황</h2>
      <div className="flex flex-wrap items-center gap-3">
        <SegmentedControl role="group" aria-label="상태 필터">
          {FILTERS.map(([key, label]) => (
            <SegmentedItem key={key} pressed={filter === key} onClick={() => setFilter(key)}>
              {label} <span className="num">{counts[key]}</span>
            </SegmentedItem>
          ))}
        </SegmentedControl>
        <SegmentedControl role="group" aria-label="도구">
          {TOOLS.map(([key, label]) => (
            <SegmentedItem key={key} pressed={tool === key} onClick={() => setTool(key)}>
              {label}
            </SegmentedItem>
          ))}
        </SegmentedControl>
        <SearchInput
          aria-label="이름, 이메일 검색"
          placeholder="이름, 이메일 검색"
          value={query}
          onCommit={setQuery}
          className="min-w-48 rounded-md border border-line-strong bg-surface px-3 py-1.5 text-sm"
        />
        <Button className="ml-auto" onClick={toggleAll} disabled={rows.length === 0}>
          {allOpen ? "모두 접기" : "모두 펼치기"}
        </Button>
      </div>
      <Card className="p-0">
        <TableRoot>
          <Table className="min-w-[960px] table-fixed">
            <colgroup>
              {columns.map((column) => (
                <col key={column} className={columnWidth(column, tool, wide)} />
              ))}
            </colgroup>
            <TableHead>
              <ToolHeads tool={tool} mirrored={mirrored} />
              <TableRow>
                {columns.map((column) =>
                  isBar(column) ? (
                    <TableHeaderCell key={column} className={mirrored && column === "jb" ? "text-right" : "text-left"}>
                      {BAR_LABEL[column]}
                    </TableHeaderCell>
                  ) : (
                    <TableHeaderCell
                      key={column}
                      aria-sort={ariaSort(column)}
                      className={cx(columnClass(column, mirrored), column === "name" && NAME_HEAD)}
                    >
                      <button
                        type="button"
                        aria-label={wide ? COUNT_NAME[column] : undefined}
                        onClick={() => toggleSort(column)}
                        className="font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                      >
                        {wide && COUNT_NAME[column] !== undefined ? COUNT_LABEL : COLUMN_LABEL[column]}
                        <span aria-hidden="true">{arrow(column)}</span>
                      </button>
                    </TableHeaderCell>
                  ),
                )}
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
                    wide={wide}
                    query={query}
                    scales={scales}
                    open={expanded.has(personKey(person))}
                    onToggle={() => toggle(person)}
                  />
                ))
              )}
            </TableBody>
          </Table>
        </TableRoot>
      </Card>
      {wide ? <BarLegend tool={tool} scales={scales} /> : null}
    </section>
  );
}
