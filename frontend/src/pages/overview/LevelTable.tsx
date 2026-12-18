import type { Level, LevelKey, Tool } from "../../api/dashboard";
import { Card } from "../../components/ui/Card";
import { Table, TableBody, TableCell, TableHead, TableHeaderCell, TableRoot, TableRow } from "../../components/ui/Table";
import { fmtNum, pctHalfUp } from "../../format";
import { cx } from "../../lib/cx";
import type { ToolKey } from "./tools";

interface LevelTableProps {
  tools: Record<ToolKey, Tool | null>;
}

type Pair = { total: number | null; active: number } | null;

const ROWS: { label: string; jira: LevelKey; smartsheet: LevelKey }[] = [
  { label: "스페이스 : 워크스페이스", jira: "space", smartsheet: "workspace" },
  { label: "프로젝트 : 시트", jira: "project", smartsheet: "sheet" },
];

function levelOf(tool: Tool | null, key: LevelKey): Pair {
  return tool?.levels.find((level: Level) => level.key === key) ?? null;
}

function accountsOf(tool: Tool | null): Pair {
  return tool === null ? null : { total: tool.accounts, active: tool.used };
}

function Side({ pair }: { pair: Pair }) {
  if (pair === null) {
    return (
      <TableCell colSpan={3} className="text-right text-gray-400">
        데이터 없음
      </TableCell>
    );
  }
  if (pair.total === null) {
    return (
      <TableCell colSpan={3} className="num text-right">
        {fmtNum(pair.active)}
      </TableCell>
    );
  }
  return (
    <>
      <TableCell className="num text-right">{fmtNum(pair.total)}</TableCell>
      <TableCell className="num text-right">{fmtNum(pair.active)}</TableCell>
      <TableCell className="num text-right text-gray-500">{pctHalfUp(pair.active, pair.total)}%</TableCell>
    </>
  );
}

function itemsOf(tool: Tool | null, key: LevelKey): Pair {
  const level = levelOf(tool, key);
  return level === null ? null : { total: null, active: level.active };
}

const HEADS = ["전체", "활동", "비율"];

function Heads({ tool }: { tool: ToolKey }) {
  return HEADS.map((head) => (
    <TableHeaderCell
      key={head}
      className={cx("border-t-2 text-right font-medium", tool === "jira" ? "border-t-jira" : "border-t-ss")}
    >
      {head}
    </TableHeaderCell>
  ));
}

export function LevelTable({ tools }: LevelTableProps) {
  return (
    <Card role="region" aria-label="단계별 비교">
      <div className="mb-3 flex items-baseline justify-between gap-2">
        <h3 className="text-sm font-medium text-gray-600 dark:text-gray-300">단계별 비교</h3>
        <span className="text-xs text-gray-400">전체 · 활동 · 비율</span>
      </div>
      <TableRoot>
        <Table className="min-w-[520px]">
          <TableHead>
            <TableRow>
              <TableHeaderCell colSpan={3} className="text-right">
                Jira
              </TableHeaderCell>
              <TableHeaderCell className="text-center">구분</TableHeaderCell>
              <TableHeaderCell colSpan={3} className="text-right">
                Smartsheet
              </TableHeaderCell>
            </TableRow>
            <TableRow>
              <Heads tool="jira" />
              <TableHeaderCell />
              <Heads tool="smartsheet" />
            </TableRow>
          </TableHead>
          <TableBody>
            {ROWS.map((row) => (
              <TableRow key={row.label}>
                <Side pair={levelOf(tools.jira, row.jira)} />
                <TableCell className="text-center">{row.label}</TableCell>
                <Side pair={levelOf(tools.smartsheet, row.smartsheet)} />
              </TableRow>
            ))}
            <TableRow>
              <Side pair={accountsOf(tools.jira)} />
              <TableCell className="text-center">계정</TableCell>
              <Side pair={accountsOf(tools.smartsheet)} />
            </TableRow>
            <TableRow className="border-t-2 border-gray-300 font-semibold dark:border-gray-600">
              <Side pair={itemsOf(tools.jira, "ticket")} />
              <TableCell className="text-center font-semibold">티켓 : 행 활동</TableCell>
              <Side pair={itemsOf(tools.smartsheet, "row")} />
            </TableRow>
          </TableBody>
        </Table>
      </TableRoot>
    </Card>
  );
}
