import { Fragment, type KeyboardEvent } from "react";
import type { Status } from "../api/types";
import type { Layout } from "../useLayout";
import type { PeopleSort, Row, SortKey, ToolCell } from "../view/people";
import { PersonDetail } from "./PersonDetail";
import styles from "./PeopleTable.module.css";

const STATE_MARK: Record<Status, { mark: string; label: string }> = {
  act: { mark: "●", label: "활성" },
  low: { mark: "▲", label: "주의" },
  none: { mark: "○", label: "미사용" },
};

type Column = { key: SortKey; label: string };

const JIRA_COLUMNS: Column[] = [
  { key: "jst", label: "상태" },
  { key: "jlast", label: "마지막 활동" },
  { key: "jsp", label: "참여 스페이스" },
];

const SHEET_COLUMNS: Column[] = [
  { key: "sst", label: "상태" },
  { key: "slast", label: "마지막 활동" },
  { key: "ssp", label: "참여 시트" },
];

interface PeopleTableProps {
  rows: Row[];
  sort: PeopleSort | null;
  layout: Layout;
  expanded: ReadonlySet<string>;
  onSort: (key: SortKey) => void;
  onToggle: (key: string) => void;
}

function ariaSort(sort: PeopleSort | null, key: SortKey) {
  if (sort?.k !== key) return "none";
  return sort.dir === 1 ? "ascending" : "descending";
}

function sortMark(sort: PeopleSort | null, key: SortKey) {
  if (sort?.k !== key) return "⇅";
  return sort.dir === 1 ? "▲" : "▼";
}

function ToolCells({ cell, reversed }: { cell: ToolCell | null; reversed: boolean }) {
  if (!cell) {
    return (
      <td className={styles.none} colSpan={3}>
        라이선스 미보유
      </td>
    );
  }
  const state = STATE_MARK[cell.st];
  const parts = [
    <td key="st">
      <span className={styles.badge} data-state={cell.st}>
        <span aria-hidden="true">{state.mark}</span> {state.label}
      </span>
    </td>,
    <td key="last">
      {cell.last.empty ? (
        <span className={styles.muted}>{cell.last.date}</span>
      ) : (
        <>
          <span className={styles.mono}>{cell.last.date}</span>
          <span className={styles.ago}>{cell.last.ago}</span>
        </>
      )}
    </td>,
    <td key="sp" className={styles.num} title={cell.spTitle}>
      {cell.pending ? "…" : cell.spCount}
    </td>,
  ];
  return <>{reversed ? parts.reverse() : parts}</>;
}

export function PeopleTable({ rows, sort, layout, expanded, onSort, onToggle }: PeopleTableProps) {
  const mirrored = layout === "desktop";
  const inline = layout !== "mobile";
  const jiraColumns = mirrored ? [...JIRA_COLUMNS].reverse() : JIRA_COLUMNS;

  const header = (column: Column) => (
    <th key={column.key} scope="col" aria-sort={ariaSort(sort, column.key)}>
      <button type="button" className={styles.sortButton} onClick={() => onSort(column.key)}>
        {column.label}
        <span aria-hidden="true">{sortMark(sort, column.key)}</span>
      </button>
    </th>
  );
  const nameHeader = (
    <th key="name" scope="col" aria-sort={ariaSort(sort, "name")}>
      <button type="button" className={styles.sortButton} onClick={() => onSort("name")}>
        이름
        <span aria-hidden="true">{sortMark(sort, "name")}</span>
      </button>
    </th>
  );
  const jiraGroup = (
    <th key="jg" colSpan={3} className={styles.jira}>
      Jira
    </th>
  );
  const sheetGroup = (
    <th key="sg" colSpan={3} className={styles.smartsheet}>
      Smartsheet
    </th>
  );
  const gap = <th key="gap" aria-hidden="true" />;

  function onKeyDown(event: KeyboardEvent<HTMLTableRowElement>, key: string) {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    onToggle(key);
  }

  return (
    <div className={styles.wrap}>
      <table className={styles.table}>
        <thead>
          <tr>{mirrored ? [jiraGroup, gap, sheetGroup] : [gap, jiraGroup, sheetGroup]}</tr>
          <tr>
            {mirrored
              ? [...jiraColumns.map(header), nameHeader, ...SHEET_COLUMNS.map(header)]
              : [nameHeader, ...jiraColumns.map(header), ...SHEET_COLUMNS.map(header)]}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const open = expanded.has(row.key);
            const nameCell = (
              <td className={styles.name}>
                <b>{row.name}</b>
                {row.emailId ? <span className={styles.email}>{row.emailId}</span> : null}
              </td>
            );
            return (
              <Fragment key={row.key}>
                <tr
                  className={styles.row}
                  data-person={row.name}
                  tabIndex={0}
                  aria-expanded={open}
                  onClick={() => onToggle(row.key)}
                  onKeyDown={(event) => onKeyDown(event, row.key)}
                >
                  {mirrored ? (
                    <>
                      <ToolCells cell={row.j} reversed />
                      {nameCell}
                      <ToolCells cell={row.s} reversed={false} />
                    </>
                  ) : (
                    <>
                      {nameCell}
                      <ToolCells cell={row.j} reversed={false} />
                      <ToolCells cell={row.s} reversed={false} />
                    </>
                  )}
                </tr>
                {inline && open ? (
                  <tr className={styles.detail}>
                    <td colSpan={7}>
                      <PersonDetail row={row} />
                    </td>
                  </tr>
                ) : null}
              </Fragment>
            );
          })}
          {rows.length === 0 ? (
            <tr>
              <td colSpan={7} className={styles.empty}>
                해당 인원 없음
              </td>
            </tr>
          ) : null}
        </tbody>
      </table>
    </div>
  );
}
