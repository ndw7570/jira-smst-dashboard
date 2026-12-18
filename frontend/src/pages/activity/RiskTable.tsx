import type { Risk } from "../../api/dashboard";
import { Badge } from "../../components/ui/Badge";
import { Card } from "../../components/ui/Card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRoot,
  TableRow,
} from "../../components/ui/Table";
import { ErrorBox } from "../../components/ErrorBox";
import { useShowAll } from "../../components/ShowAll";
import { fmtNum } from "../../format";
import { OpenRow } from "../../unit/OpenRow";
import { useOpenPanel } from "../../unit/unitPanelContext";
import { ToolDot } from "../overview/ToolDot";

const SHOWN = 6;

interface RiskTableProps {
  risk: Risk[] | null;
  toolMissing: boolean;
  error: string | null;
  today: string;
}

export function RiskTable({ risk, toolMissing, error, today }: RiskTableProps) {
  const rows = risk ?? [];
  const openPanel = useOpenPanel();
  const { visible, controlsId, toggle } = useShowAll(rows, SHOWN);
  return (
    <Card role="region" aria-label="Smartsheet 리스크 표시 작업">
      <h3 className="flex items-center gap-2 font-semibold">
        <ToolDot tool="smartsheet" />
        Smartsheet 리스크 표시 작업
      </h3>
      {toolMissing ? (
        <div className="mt-3">
          <ErrorBox reason={error ?? ""} />
        </div>
      ) : (
        <>
          <p className="mt-3 text-sm text-gray-500 dark:text-gray-400">
            리스크 표시 작업{" "}
            <span data-testid="risk-count" className="num text-lg font-semibold text-gray-900 dark:text-gray-50">
              {risk === null ? "-" : fmtNum(risk.length)}
            </span>
            건
          </p>
          {risk === null ? null : rows.length === 0 ? (
            <p className="mt-3 py-6 text-center text-sm text-gray-400">해당 없음</p>
          ) : (
            <TableRoot className="mt-2">
              <Table>
                <TableHead>
                  <TableRow>
                    <TableHeaderCell>리스크 작업</TableHeaderCell>
                    <TableHeaderCell>시트</TableHeaderCell>
                    <TableHeaderCell>R/O</TableHeaderCell>
                    <TableHeaderCell aria-hidden="true" />
                  </TableRow>
                </TableHead>
                <TableBody id={controlsId}>
                  {visible.map((row, index) => (
                    <OpenRow
                      key={`${index}-${row.t}`}
                      onOpen={(element) => openPanel({ kind: "risk", rows, index, today }, element)}
                    >
                      <TableCell className="max-w-56 truncate" title={row.desc || row.t}>
                        {row.t || "-"}
                      </TableCell>
                      <TableCell className="max-w-40 truncate" title={row.sh}>
                        {row.sh}
                      </TableCell>
                      <TableCell>
                        <Badge title={row.desc || row.t}>{row.ro || "-"}</Badge>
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
