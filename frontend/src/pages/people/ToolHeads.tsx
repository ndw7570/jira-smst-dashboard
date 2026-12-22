import { TableHeaderCell, TableRow } from "../../components/ui/Table";
import { cx } from "../../lib/cx";
import type { ToolChoice } from "../../people/filter";
import { ToolDot } from "../overview/ToolDot";
import { NAME_AXIS } from "./columns";

export function ToolHeads({ tool, mirrored }: { tool: ToolChoice; mirrored: boolean }) {
  if (tool !== "both") return null;
  if (mirrored) {
    return (
      <TableRow>
        <TableHeaderCell colSpan={4} className="border-t-2 border-t-jira text-right text-jira-3">
          ◀ Jira
        </TableHeaderCell>
        <TableHeaderCell className={cx("border-t-2 border-t-transparent", NAME_AXIS)} />
        <TableHeaderCell colSpan={4} className="border-t-2 border-t-ss text-left text-ss-3">
          Smartsheet ▶
        </TableHeaderCell>
      </TableRow>
    );
  }
  return (
    <TableRow>
      <TableHeaderCell className="border-t-2 border-t-transparent" />
      <TableHeaderCell colSpan={3} className="border-t-2 border-t-jira">
        <ToolDot tool="jira" /> Jira
      </TableHeaderCell>
      <TableHeaderCell colSpan={3} className="border-t-2 border-t-ss">
        <ToolDot tool="smartsheet" /> Smartsheet
      </TableHeaderCell>
    </TableRow>
  );
}
