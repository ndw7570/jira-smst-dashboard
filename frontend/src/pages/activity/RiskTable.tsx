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
import { fmtNum } from "../../format";
import { ToolDot } from "../overview/ToolDot";

const SHOWN = 6;

interface RiskTableProps {
  risk: Risk[] | null;
  toolMissing: boolean;
  error: string | null;
}

export function RiskTable({ risk, toolMissing, error }: RiskTableProps) {
  const rows = risk ?? [];
  const more = rows.length - SHOWN;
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
                  </TableRow>
                </TableHead>
                <TableBody>
                  {rows.slice(0, SHOWN).map((row, index) => (
                    <TableRow key={`${index}-${row.t}`}>
                      <TableCell className="max-w-56 truncate" title={row.desc || row.t}>
                        {row.t || "-"}
                      </TableCell>
                      <TableCell className="max-w-40 truncate" title={row.sh}>
                        {row.sh}
                      </TableCell>
                      <TableCell>
                        <Badge title={row.desc || row.t}>{row.ro || "-"}</Badge>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableRoot>
          )}
          {more > 0 ? <p className="mt-2 text-xs text-gray-400">외 {fmtNum(more)}건</p> : null}
        </>
      )}
    </Card>
  );
}
