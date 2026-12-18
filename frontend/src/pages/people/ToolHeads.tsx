import { TableHeaderCell, TableRow } from "../../components/ui/Table";
import type { ToolChoice } from "../../people/filter";
import { ToolDot } from "../overview/ToolDot";

export function ToolHeads({ tool }: { tool: ToolChoice }) {
  return (
    <TableRow>
      {tool !== "s" ? (
        <TableHeaderCell colSpan={3} className="border-t-2 border-t-jira">
          <ToolDot tool="jira" /> Jira
        </TableHeaderCell>
      ) : null}
      <TableHeaderCell className="border-t-2 border-t-transparent" />
      {tool !== "j" ? (
        <TableHeaderCell colSpan={3} className="border-t-2 border-t-ss">
          <ToolDot tool="smartsheet" /> Smartsheet
        </TableHeaderCell>
      ) : null}
    </TableRow>
  );
}
