import type { JiraRisk, JiraRiskTotal } from "../../api/dashboard";
import { ErrorBox } from "../../components/ErrorBox";
import { useShowAll } from "../../components/ShowAll";
import { Card } from "../../components/ui/Card";
import { Table, TableBody, TableCell, TableHead, TableHeaderCell, TableRoot, TableRow } from "../../components/ui/Table";
import { fmtNum } from "../../format";
import { OpenRow } from "../../unit/OpenRow";
import { FlagMark, OverdueDays, PriorityBadge, TicketLink } from "../../unit/JiraRiskParts";
import { useOpenPanel } from "../../unit/unitPanelContext";
import { ToolDot } from "../overview/ToolDot";

const SHOWN = 6;
const TITLE = "Jira 리스크 티켓";

interface JiraRiskTableProps {
  risk: JiraRisk[] | null;
  total: JiraRiskTotal | null;
  toolMissing: boolean;
  error: string | null;
}

function TotalLine({ total }: { total: JiraRiskTotal | null }) {
  if (total === null || total.overdue_open === null) return null;
  return (
    <span className="ml-2 text-xs text-ink-3">
      기한 지난 미완료 <span className="num">{fmtNum(total.overdue_open)}</span> ({total.day.slice(5)} 기준)
    </span>
  );
}

export function JiraRiskTable({ risk, total, toolMissing, error }: JiraRiskTableProps) {
  const rows = risk ?? [];
  const openPanel = useOpenPanel();
  const { visible, controlsId, toggle } = useShowAll(rows, SHOWN);
  return (
    <Card role="region" aria-label={TITLE}>
      <h3 className="flex items-center gap-2 font-semibold">
        <ToolDot tool="jira" />
        {TITLE}
      </h3>
      {toolMissing ? (
        <div className="mt-3">
          <ErrorBox reason={error ?? ""} />
        </div>
      ) : (
        <>
          <p className="mt-3 text-sm text-ink-3">
            리스크 티켓{" "}
            <span data-testid="jira-risk-count" className="num text-lg font-semibold text-ink">
              {risk === null ? "-" : fmtNum(risk.length)}
            </span>
            <TotalLine total={total} />
          </p>
          {risk === null ? null : rows.length === 0 ? (
            <p className="mt-3 py-6 text-center text-sm text-ink-3">해당 없음</p>
          ) : (
            <TableRoot className="mt-2">
              <Table>
                <TableHead>
                  <TableRow>
                    <TableHeaderCell>프로젝트</TableHeaderCell>
                    <TableHeaderCell>티켓</TableHeaderCell>
                    <TableHeaderCell>담당자</TableHeaderCell>
                    <TableHeaderCell>기한</TableHeaderCell>
                    <TableHeaderCell className="text-right">지난 일수</TableHeaderCell>
                    <TableHeaderCell>우선순위</TableHeaderCell>
                    <TableHeaderCell aria-label="깃발" />
                    <TableHeaderCell aria-hidden="true" />
                  </TableRow>
                </TableHead>
                <TableBody id={controlsId}>
                  {visible.map((row, index) => (
                    <OpenRow key={row.key} onOpen={(element) => openPanel({ kind: "jira-risk", rows, index }, element)}>
                      <TableCell className="max-w-40 truncate" title={row.project}>
                        {row.project}
                      </TableCell>
                      <TableCell className="whitespace-nowrap" title={row.summary}>
                        <TicketLink risk={row} />
                      </TableCell>
                      <TableCell className="max-w-32 truncate">{row.assignee || "-"}</TableCell>
                      <TableCell className="num whitespace-nowrap">{row.due ?? "-"}</TableCell>
                      <TableCell className="text-right">
                        <OverdueDays days={row.overdue_days} />
                      </TableCell>
                      <TableCell>
                        <PriorityBadge priority={row.priority} />
                      </TableCell>
                      <TableCell>
                        <FlagMark flagged={row.flagged} />
                      </TableCell>
                    </OpenRow>
                  ))}
                </TableBody>
              </Table>
            </TableRoot>
          )}
          {toggle}
        </>
      )}
    </Card>
  );
}
