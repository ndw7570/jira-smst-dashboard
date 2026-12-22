import type { Person, PersonTool } from "../../api/dashboard";
import { TableCell, TableRow } from "../../components/ui/Table";
import { agoText, daysAgo, fmtNum } from "../../format";
import { cx } from "../../lib/cx";
import { isMirrored, tableColumns, type BarColumn, type SortColumn, type TableColumn, type ToolChoice } from "../../people/filter";
import { periodDays } from "../../period/period";
import { TOOL_NAME, type ToolKey } from "../overview/tools";
import { columnClass, isBar } from "./columns";

export type ToolColumn = Exclude<SortColumn, "name">;
type CellKind = "status" | "last" | "count";

const TOOL_CELL: Record<ToolColumn, { side: "j" | "s"; kind: CellKind }> = {
  js: { side: "j", kind: "status" },
  jl: { side: "j", kind: "last" },
  jc: { side: "j", kind: "count" },
  ss: { side: "s", kind: "status" },
  sl: { side: "s", kind: "last" },
  sc: { side: "s", kind: "count" },
};

function statusText(tool: PersonTool | null): string {
  if (tool === null) return "계정 없음";
  return tool.used ? "● 사용" : "○ 미사용";
}

function lastText(tool: PersonTool | null, end: string): string {
  if (tool === null) return "-";
  return tool.last === null ? agoText(null) : daysAgo(tool.last, end);
}

const OLD_DAYS = 120;

function isOld(tool: PersonTool | null, end: string): boolean {
  return tool !== null && tool.last !== null && periodDays(tool.last, end) - 1 > OLD_DAYS;
}

export function ToolCell({
  column,
  person,
  end,
  mirrored,
  flagOld = false,
}: {
  column: ToolColumn;
  person: Person;
  end: string;
  mirrored: boolean;
  flagOld?: boolean;
}) {
  const { side, kind } = TOOL_CELL[column];
  const tool = person[side];
  const place = columnClass(column, mirrored);
  if (kind === "status") return <TableCell className={cx(tool === null && "text-ink-3", place)}>{statusText(tool)}</TableCell>;
  if (kind === "last")
    return <TableCell className={cx(place, flagOld && isOld(tool, end) && "text-warn-ink")}>{lastText(tool, end)}</TableCell>;
  return <TableCell className={cx("num", place)}>{tool === null ? "-" : fmtNum(tool.count)}</TableCell>;
}

const UNIT_LABEL: Record<ToolKey, string> = { jira: "Jira 스페이스", smartsheet: "Smartsheet 시트" };

const SIDE_TOOL: Record<"j" | "s", ToolKey> = { j: "jira", s: "smartsheet" };

export interface BarScale {
  value: number;
  basis: "p95" | "max";
}

export type BarScales = Record<"j" | "s", BarScale | null>;

const OVER_TEXT = "기준 넘음";

const BAR_SIDE: Record<BarColumn, "j" | "s"> = { jb: "j", sb: "s" };

const BAR_FILL: Record<"j" | "s", { used: string; zero: string; over: string }> = {
  j: { used: "bg-jira", zero: "bg-jira-soft", over: "bg-jira-3" },
  s: { used: "bg-ss", zero: "bg-ss-soft", over: "bg-ss-3" },
};

const ZERO_BAR = 2;

function barWidth(count: number, reference: number): number {
  if (count === 0) return ZERO_BAR;
  return Math.min(100, Math.max(ZERO_BAR, (count / reference) * 100));
}

function BarCell({ column, person, scales, growLeft }: { column: BarColumn; person: Person; scales: BarScales; growLeft: boolean }) {
  const side = BAR_SIDE[column];
  const tool = person[side];
  const scale = scales[side];
  if (tool === null || scale === null) return <TableCell />;
  const over = tool.count > scale.value;
  return (
    <TableCell title={over ? OVER_TEXT : undefined}>
      <div aria-hidden="true" className="relative h-[14px] w-full">
        <span
          data-bar
          className={cx(
            "absolute top-0 h-[14px] overflow-hidden rounded-[4px]",
            growLeft ? "right-0" : "left-0",
            tool.count === 0 ? BAR_FILL[side].zero : BAR_FILL[side].used,
          )}
          style={{ width: `${barWidth(tool.count, scale.value)}%` }}
        >
          {over ? (
            <span data-over className={cx("absolute top-0 h-full w-[2px]", growLeft ? "left-0" : "right-0", BAR_FILL[side].over)} />
          ) : null}
        </span>
      </div>
      {over ? <span className="sr-only">{OVER_TEXT}</span> : null}
    </TableCell>
  );
}
type Side = "name" | "j" | "s";

interface DetailCell {
  side: Side;
  span: number;
}

function sideOf(column: TableColumn): Side {
  if (column === "name") return "name";
  return isBar(column) ? BAR_SIDE[column] : TOOL_CELL[column].side;
}

function detailCells(columns: TableColumn[]): DetailCell[] {
  const cells: DetailCell[] = [];
  for (const column of columns) {
    const side = sideOf(column);
    const last = cells[cells.length - 1];
    if (last !== undefined && last.side === side) last.span += 1;
    else cells.push({ side, span: 1 });
  }
  return cells;
}

function Units({ tool, kind, alignEnd }: { tool: PersonTool | null; kind: ToolKey; alignEnd: boolean }) {
  return (
    <div className={cx("flex flex-col gap-0.5 text-xs leading-4", alignEnd && "items-end text-right")}>
      <h4 className="font-semibold text-ink-3">{UNIT_LABEL[kind]}</h4>
      {tool === null ? (
        <p className="text-ink-3">계정 없음</p>
      ) : tool.units.length === 0 ? (
        <p className="text-ink-3">기간 안 활동 없음</p>
      ) : (
        <ul
          aria-label={`${TOOL_NAME[kind]} 단위별 건수`}
          className={cx("flex flex-wrap gap-1 text-ink-2", alignEnd && "justify-end")}
        >
          {tool.units.map(([unit, count]) => (
            <li key={unit} className="break-words rounded-full border border-line-strong bg-surface px-2">
              {unit} <span className="num">{fmtNum(count)}건</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function emailMatches(email: string, query: string): boolean {
  const needle = query.trim().toLowerCase();
  return needle !== "" && email.toLowerCase().includes(needle);
}

export function PersonRow({
  person,
  end,
  tool,
  wide,
  query,
  scales,
  open,
  onToggle,
}: {
  person: Person;
  end: string;
  tool: ToolChoice;
  wide: boolean;
  query: string;
  scales: BarScales;
  open: boolean;
  onToggle: () => void;
}) {
  const detailId = `person-${person.email}`;
  const emailId = person.email.split("@")[0];
  const mirrored = isMirrored(tool, wide);
  const columns = tableColumns(tool, wide);
  const showEmail = emailMatches(person.email, query);
  return (
    <>
      <TableRow>
        {columns.map((column) =>
          column === "name" ? (
            <TableCell key={column} className={cx(columnClass(column, mirrored), "py-1")}>
              <button
                type="button"
                title={`${person.name} (${emailId})`}
                aria-label={`${person.name} (${emailId})`}
                aria-expanded={open}
                aria-controls={open ? detailId : undefined}
                onClick={onToggle}
                className="flex w-full min-w-0 items-center justify-start gap-2 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
              >
                <span aria-hidden="true">{open ? "▾" : "▸"}</span>
                <span className="min-w-0 truncate font-medium leading-5">{person.name}</span>
              </button>
              {showEmail ? (
                <div aria-hidden="true" data-testid="matched-email" className="truncate text-xs leading-4 text-ink-3">
                  {emailId}
                </div>
              ) : null}
            </TableCell>
          ) : isBar(column) ? (
            <BarCell key={column} column={column} person={person} scales={scales} growLeft={mirrored && column === "jb"} />
          ) : (
            <ToolCell key={column} column={column} person={person} end={end} mirrored={mirrored} flagOld />
          ),
        )}
      </TableRow>
      {open ? (
        <TableRow id={detailId} className="bg-page">
          {detailCells(columns).map((cell, index) =>
            cell.side === "name" ? (
              <TableCell
                key={index}
                className={cx(columnClass("name", mirrored), "whitespace-normal break-all align-top text-xs leading-4 text-ink-3")}
              >
                {emailId}
              </TableCell>
            ) : (
              <TableCell key={index} colSpan={cell.span} className="whitespace-normal align-top">
                <Units tool={person[cell.side]} kind={SIDE_TOOL[cell.side]} alignEnd={mirrored && cell.side === "j"} />
              </TableCell>
            ),
          )}
        </TableRow>
      ) : null}
    </>
  );
}
