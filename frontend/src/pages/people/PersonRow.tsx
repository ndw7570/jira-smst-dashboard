import type { Person, PersonTool } from "../../api/dashboard";
import { TableCell, TableRow } from "../../components/ui/Table";
import { agoText, daysAgo, fmtNum } from "../../format";
import { cx } from "../../lib/cx";
import { columnOrder, isMirrored, type SortColumn, type ToolChoice } from "../../people/filter";
import { TOOL_NAME, type ToolKey } from "../overview/tools";
import { columnClass } from "./columns";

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

export function ToolCell({ column, person, end, mirrored }: { column: ToolColumn; person: Person; end: string; mirrored: boolean }) {
  const { side, kind } = TOOL_CELL[column];
  const tool = person[side];
  const place = columnClass(column, mirrored);
  if (kind === "status") return <TableCell className={cx(tool === null && "text-ink-3", place)}>{statusText(tool)}</TableCell>;
  if (kind === "last") return <TableCell className={place}>{lastText(tool, end)}</TableCell>;
  return <TableCell className={cx("num", place)}>{tool === null ? "-" : fmtNum(tool.count)}</TableCell>;
}

function unitsText(tool: PersonTool | null): string {
  if (tool === null) return "계정 없음";
  if (tool.units.length === 0) return "활동 없음";
  return tool.units.map(([unit, count]) => `${unit} ${fmtNum(count)}건`).join(", ");
}

export function PersonRow({
  person,
  end,
  tool,
  wide,
  open,
  onToggle,
}: {
  person: Person;
  end: string;
  tool: ToolChoice;
  wide: boolean;
  open: boolean;
  onToggle: () => void;
}) {
  const detailId = `person-${person.email}`;
  const emailId = person.email.split("@")[0];
  const mirrored = isMirrored(tool, wide);
  const columns = columnOrder(tool, wide);
  const units: [ToolKey, PersonTool | null][] = [];
  if (tool !== "s") units.push(["jira", person.j]);
  if (tool !== "j") units.push(["smartsheet", person.s]);
  const detail = [emailId, ...units.map(([kind, value]) => `${TOOL_NAME[kind]} ${unitsText(value)}`)];
  return (
    <TableRow>
      {columns.map((column) =>
        column === "name" ? (
          <TableCell key={column} className={cx(columnClass(column, mirrored), "py-1")}>
            <button
              type="button"
              title={`${person.name} (${emailId})`}
              aria-expanded={open}
              aria-controls={open ? detailId : undefined}
              onClick={onToggle}
              className={cx(
                "flex w-full min-w-0 items-center gap-2 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus",
                mirrored && "justify-center text-center",
              )}
            >
              <span aria-hidden="true">{open ? "▾" : "▸"}</span>
              <span className="min-w-0 truncate font-medium leading-5">{person.name}</span>
            </button>
            {open ? (
              <div id={detailId} title={detail.join(" | ")} className="truncate text-xs leading-4 text-ink-3">
                {detail.map((part, index) => (
                  <span key={index} className={index > 0 ? "ml-3" : undefined}>
                    {part}
                  </span>
                ))}
              </div>
            ) : null}
          </TableCell>
        ) : (
          <ToolCell key={column} column={column} person={person} end={end} mirrored={mirrored} />
        ),
      )}
    </TableRow>
  );
}
