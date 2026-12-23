import { Table, TableBody, TableCell, TableHead, TableHeaderCell, TableRoot, TableRow } from "../../components/ui/Table";
import { fmtNum } from "../../format";
import { cx, focusRing } from "../../lib/cx";
import {
  lastText,
  projectColumns,
  type ProjectColumn,
  type ProjectRow,
  type ProjectSort,
  type ProjectTool,
} from "../../projects/rows";
import { OpenRow } from "../../unit/OpenRow";

const NAME_LABEL: Record<ProjectTool, string> = { j: "스페이스", s: "시트" };

const LABEL: Record<Exclude<ProjectColumn, "name">, string> = {
  ws: "워크스페이스",
  owner: "오너",
  people: "참여자",
  items: "활동 건수",
  progress: "완료율",
  last: "최근 활동",
};

const RIGHT: ProjectColumn[] = ["people", "items", "progress"];

function Progress({ percent }: { percent: number | null }) {
  if (percent === null) return <span className="text-ink-3">-</span>;
  return (
    <span className="inline-flex items-center justify-end gap-2">
      <span className="num">{percent}%</span>
      <span
        role="meter"
        aria-label={`완료율 ${percent}%`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        className="h-1.5 w-12 overflow-hidden rounded-full bg-surface-2"
      >
        <span className="block h-full bg-jira" style={{ width: `${percent}%` }} />
      </span>
    </span>
  );
}

interface ProjectsTableProps {
  tool: ProjectTool;
  rows: ProjectRow[];
  sort?: ProjectSort | null;
  onSort?: (column: ProjectColumn) => void;
  onOpen?: (row: ProjectRow, element: HTMLTableRowElement) => void;
}

function Cells({ tool, row }: { tool: ProjectTool; row: ProjectRow }) {
  return (
    <>
      <TableCell className="max-w-64 truncate" title={row.name}>
        {row.name}
      </TableCell>
      {tool === "s" ? (
        <TableCell className={cx("max-w-48 truncate", row.workspace === null && "text-ink-3")}>
          {row.workspace ?? "-"}
        </TableCell>
      ) : null}
      <TableCell className={cx("max-w-40 truncate", row.owner === null && "text-ink-3")} title={row.owner ?? undefined}>
        {row.owner ?? "-"}
      </TableCell>
      <TableCell className="num text-right">{fmtNum(row.people)}명</TableCell>
      <TableCell className="num text-right">{fmtNum(row.items)}</TableCell>
      <TableCell className="text-right">
        <Progress percent={row.progress} />
      </TableCell>
      <TableCell className={cx(row.quiet && "text-ink-3")}>{lastText(row)}</TableCell>
    </>
  );
}

export function ProjectsTable({ tool, rows, sort = null, onSort, onOpen }: ProjectsTableProps) {
  const columns = projectColumns(tool);
  const label = (column: ProjectColumn) => (column === "name" ? NAME_LABEL[tool] : LABEL[column]);
  const ariaSort = (column: ProjectColumn) =>
    sort?.column === column ? (sort.direction === "asc" ? "ascending" : "descending") : "none";
  const arrow = (column: ProjectColumn) => (sort?.column === column ? (sort.direction === "asc" ? " ▲" : " ▼") : "");
  const width = columns.length + (onOpen ? 1 : 0);

  return (
    <TableRoot>
      <Table aria-label="프로젝트 현황">
        <TableHead>
          <TableRow>
            {columns.map((column) => (
              <TableHeaderCell
                key={column}
                aria-sort={onSort ? ariaSort(column) : undefined}
                className={cx(RIGHT.includes(column) && "text-right")}
              >
                {onSort ? (
                  <button type="button" onClick={() => onSort(column)} className={cx("font-semibold", focusRing)}>
                    {label(column)}
                    <span aria-hidden="true">{arrow(column)}</span>
                  </button>
                ) : (
                  label(column)
                )}
              </TableHeaderCell>
            ))}
            {onOpen ? <TableHeaderCell aria-hidden="true" /> : null}
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.length === 0 ? (
            <TableRow>
              <TableCell colSpan={width} className="py-8 text-center text-ink-3">
                해당 없음
              </TableCell>
            </TableRow>
          ) : (
            rows.map((row) =>
              onOpen ? (
                <OpenRow key={row.id} onOpen={(element) => onOpen(row, element)}>
                  <Cells tool={tool} row={row} />
                </OpenRow>
              ) : (
                <TableRow key={row.id}>
                  <Cells tool={tool} row={row} />
                </TableRow>
              ),
            )
          )}
        </TableBody>
      </Table>
    </TableRoot>
  );
}
