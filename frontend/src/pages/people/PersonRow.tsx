import type { Person, PersonTool } from "../../api/dashboard";
import { TableCell, TableRow } from "../../components/ui/Table";
import { agoText, daysAgo, fmtNum } from "../../format";
import { cx } from "../../lib/cx";
import type { ToolChoice } from "../../people/filter";
import { TOOL_NAME, type ToolKey } from "../overview/tools";

const UNIT_LABEL: Record<ToolKey, string> = { jira: "Jira 스페이스", smartsheet: "Smartsheet 시트" };

function statusText(tool: PersonTool | null): string {
  if (tool === null) return "계정 없음";
  return tool.used ? "● 사용" : "○ 미사용";
}

function lastText(tool: PersonTool | null, end: string): string {
  if (tool === null) return "-";
  return tool.last === null ? agoText(null) : daysAgo(tool.last, end);
}

function ToolCells({ tool, end }: { tool: PersonTool | null; end: string }) {
  return (
    <>
      <TableCell className={cx(tool === null && "text-gray-400 dark:text-gray-500")}>{statusText(tool)}</TableCell>
      <TableCell>{lastText(tool, end)}</TableCell>
      <TableCell className="num text-right">{tool === null ? "-" : fmtNum(tool.count)}</TableCell>
    </>
  );
}

function Units({ tool, kind }: { tool: PersonTool | null; kind: ToolKey }) {
  return (
    <div className="min-w-0 flex-1">
      <h4 className="mb-1 text-xs font-semibold text-gray-500 dark:text-gray-400">{UNIT_LABEL[kind]}</h4>
      {tool === null ? (
        <p className="text-sm text-gray-400">계정 없음</p>
      ) : tool.units.length === 0 ? (
        <p className="text-sm text-gray-400">활동 없음</p>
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
  open,
  onToggle,
}: {
  person: Person;
  end: string;
  tool: ToolChoice;
  open: boolean;
  onToggle: () => void;
}) {
  const detailId = `person-${person.email}`;
  const showJira = tool !== "s";
  const showSmartsheet = tool !== "j";
  return (
    <>
      <TableRow>
        {showJira ? <ToolCells tool={person.j} end={end} /> : null}
        <TableCell>
          <button
            type="button"
            aria-expanded={open}
            aria-controls={open ? detailId : undefined}
            onClick={onToggle}
            className="flex items-center gap-2 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500"
          >
            <span aria-hidden="true">{open ? "▾" : "▸"}</span>
            <span>
              <span className="block font-medium">{person.name}</span>
              <span className="block text-xs text-gray-500 dark:text-gray-400">{person.email.split("@")[0]}</span>
            </span>
          </button>
        </TableCell>
        {showSmartsheet ? <ToolCells tool={person.s} end={end} /> : null}
      </TableRow>
      {open ? (
        <TableRow id={detailId}>
          <TableCell colSpan={tool === "both" ? 7 : 4} className="bg-gray-50 dark:bg-gray-950">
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
