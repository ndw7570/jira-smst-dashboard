import type { Person, PersonTool } from "../../api/dashboard";
import { TableCell, TableRow } from "../../components/ui/Table";
import { agoText, daysAgo, fmtNum } from "../../format";
import { cx } from "../../lib/cx";
import { columnOrder, isMirrored, type SortColumn, type ToolChoice } from "../../people/filter";
import { TOOL_NAME, type ToolKey } from "../overview/tools";
import { columnClass } from "./columns";

const UNIT_LABEL: Record<ToolKey, string> = { jira: "Jira 스페이스", smartsheet: "Smartsheet 시트" };

type ToolColumn = Exclude<SortColumn, "name">;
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

function ToolCell({ column, person, end, mirrored }: { column: ToolColumn; person: Person; end: string; mirrored: boolean }) {
  const { side, kind } = TOOL_CELL[column];
  const tool = person[side];
  const place = columnClass(column, mirrored);
  if (kind === "status") return <TableCell className={cx(tool === null && "text-ink-3", place)}>{statusText(tool)}</TableCell>;
  if (kind === "last") return <TableCell className={place}>{lastText(tool, end)}</TableCell>;
  return <TableCell className={cx("num", place)}>{tool === null ? "-" : fmtNum(tool.count)}</TableCell>;
}

function Units({ tool, kind }: { tool: PersonTool | null; kind: ToolKey }) {
  return (
    <div className="min-w-0 flex-1">
      <h4 className="mb-1 text-xs font-semibold text-ink-3">{UNIT_LABEL[kind]}</h4>
      {tool === null ? (
        <p className="text-sm text-ink-3">계정 없음</p>
      ) : tool.units.length === 0 ? (
        <p className="text-sm text-ink-3">활동 없음</p>
      ) : (
        <ul aria-label={`${TOOL_NAME[kind]} 단위별 건수`} className="flex flex-col gap-0.5 text-sm">
          {tool.units.map(([unit, count]) => (
            <li key={unit} className="flex justify-between gap-3">
              <span className="truncate">{unit}</span>
              <span className="num shrink-0">{count}건</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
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
  const showJira = tool !== "s";
  const showSmartsheet = tool !== "j";
  const mirrored = isMirrored(tool, wide);
  const columns = columnOrder(tool, wide);
  return (
    <>
      <TableRow>
        {columns.map((column) =>
          column === "name" ? (
            <TableCell key={column} className={columnClass(column, mirrored)}>
              <button
                type="button"
                aria-expanded={open}
                aria-controls={open ? detailId : undefined}
                onClick={onToggle}
                className={cx(
                  "flex items-center gap-2 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus",
                  mirrored && "mx-auto text-center",
                )}
              >
                <span aria-hidden="true">{open ? "▾" : "▸"}</span>
                <span>
                  <span className="block font-medium">{person.name}</span>
                  <span className="block text-xs text-ink-3">{person.email.split("@")[0]}</span>
                </span>
              </button>
            </TableCell>
          ) : (
            <ToolCell key={column} column={column} person={person} end={end} mirrored={mirrored} />
          ),
        )}
      </TableRow>
      {open ? (
        <TableRow id={detailId}>
          <TableCell colSpan={columns.length} className="bg-page">
            <div className="flex flex-col gap-4 whitespace-normal sm:flex-row">
              {showJira ? <Units tool={person.j} kind="jira" /> : null}
              {showSmartsheet ? <Units tool={person.s} kind="smartsheet" /> : null}
            </div>
          </TableCell>
        </TableRow>
      ) : null}
    </>
  );
}
