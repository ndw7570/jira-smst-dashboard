import { useId, useMemo, useState } from "react";
import type { Level, LevelKey, Tool, TreeNode } from "../../api/dashboard";
import { useEChart } from "../../charts/useEChart";
import { ErrorBox } from "../../components/ErrorBox";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { Table, TableBody, TableCell, TableHead, TableHeaderCell, TableRoot, TableRow } from "../../components/ui/Table";
import { agoText, fmtNum } from "../../format";
import { useTheme } from "../../theme";
import { ToolDot } from "./ToolDot";
import { treemapOption } from "./treemapOption";
import { TOOL_NAME, type ToolKey } from "./tools";

const PATH_TEXT: Record<ToolKey, string> = {
  jira: "스페이스 = 프로젝트 › 티켓",
  smartsheet: "워크스페이스 › 시트 › 행",
};

const TILES: Record<ToolKey, [LevelKey, string][]> = {
  jira: [
    ["space", "스페이스"],
    ["project", "프로젝트"],
    ["ticket", "티켓"],
  ],
  smartsheet: [
    ["workspace", "워크스페이스"],
    ["sheet", "시트"],
    ["row", "행"],
  ],
};

const ITEM_WORD: Record<ToolKey, string> = { jira: "티켓", smartsheet: "행" };
const QUIET_WORD: Record<ToolKey, string> = { jira: "스페이스", smartsheet: "시트" };

const LEGEND = [
  { label: "7일 내", jira: "bg-jira-3", smartsheet: "bg-ss-3" },
  { label: "8~14일", jira: "bg-jira", smartsheet: "bg-ss" },
  { label: "15일 이상", jira: "bg-jira-1", smartsheet: "bg-ss-1" },
];

function Tile({ label, level }: { label: string; level: Level | undefined }) {
  const big = level === undefined ? "-" : fmtNum(level.total ?? level.active);
  const small =
    level === undefined ? "데이터 없음" : level.total === null ? "활동" : `활동 ${fmtNum(level.active)}`;
  return (
    <div className="rounded-lg bg-gray-50 py-2 dark:bg-gray-800">
      <div className="text-xs text-gray-500 dark:text-gray-400">{label}</div>
      <div className="num text-lg font-semibold">{big}</div>
      <div className="text-[11px] text-gray-500 dark:text-gray-400">{small}</div>
    </div>
  );
}

function Treemap({ tool, tree }: { tool: ToolKey; tree: TreeNode[] }) {
  const theme = useTheme();
  const option = useMemo(() => treemapOption(tool, tree, theme), [tool, tree, theme]);
  const ref = useEChart(option, { theme });
  return <div ref={ref} data-chart role="img" aria-label={`${TOOL_NAME[tool]} 트리맵 그림`} className="mt-3 h-96 w-full" />;
}

interface UnitRow {
  id: string;
  path: string;
  value: number;
  lastDays: number | null;
}

function unitRows(nodes: TreeNode[], parent: string | null): UnitRow[] {
  return nodes
    .filter((node) => node.children.length > 0)
    .flatMap((node) => {
      const path = parent === null ? node.name : `${parent} › ${node.name}`;
      return [{ id: node.id, path, value: node.value, lastDays: node.last_days }, ...unitRows(node.children, path)];
    });
}

function TreeTable({ id, tree }: { id: string; tree: TreeNode[] }) {
  return (
    <TableRoot id={id} className="mt-2">
      <Table>
        <TableHead>
          <TableRow>
            <TableHeaderCell>단위</TableHeaderCell>
            <TableHeaderCell className="text-right">활동 건수</TableHeaderCell>
            <TableHeaderCell>최근 활동</TableHeaderCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {unitRows(tree, null).map((row) => (
            <TableRow key={row.id}>
              <TableCell>{row.path}</TableCell>
              <TableCell className="num text-right">{fmtNum(row.value)}</TableCell>
              <TableCell>{agoText(row.lastDays)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableRoot>
  );
}

interface TreemapCardProps {
  tool: ToolKey;
  data: Tool | null;
  error: string | null;
}

export function TreemapCard({ tool, data, error }: TreemapCardProps) {
  const [showTable, setShowTable] = useState(false);
  const tableId = useId();
  const levels = data?.levels ?? [];
  const quiet = data?.quiet.length ?? 0;
  const hasTree = data !== null && data.tree.length > 0;
  return (
    <Card role="region" aria-label={`${TOOL_NAME[tool]} 트리맵`}>
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="flex items-center gap-2 font-semibold">
          <ToolDot tool={tool} />
          {TOOL_NAME[tool]}
        </h3>
        <span className="text-xs text-gray-400">{PATH_TEXT[tool]}</span>
        <span className="ml-auto flex flex-wrap items-center gap-1.5 text-xs text-gray-500 dark:text-gray-400">
          최근 활동
          {LEGEND.map((step) => (
            <span key={step.label} className="flex items-center gap-1.5">
              <i aria-hidden="true" className={`ml-1 block h-2.5 w-4 rounded-sm ${step[tool]}`} />
              {step.label}
            </span>
          ))}
        </span>
      </div>
      {data === null ? (
        <div className="mt-3">
          <ErrorBox reason={error ?? ""} />
        </div>
      ) : (
        <>
          <div className="mt-3 grid grid-cols-3 gap-2 text-center">
            {TILES[tool].map(([key, label]) => (
              <Tile key={key} label={label} level={levels.find((level) => level.key === key)} />
            ))}
          </div>
          {hasTree ? (
            <Treemap tool={tool} tree={data.tree} />
          ) : (
            <p className="mt-3 py-10 text-center text-sm text-gray-400">해당 데이터 없음</p>
          )}
          <p className="mt-1 text-xs text-gray-400">
            클릭: 하위 이동 · 하단 경로: 상위 이동 · 크기: 활동 {ITEM_WORD[tool]} 수
            {quiet > 0 ? ` · 활동 없는 ${QUIET_WORD[tool]} ${fmtNum(quiet)}개 제외` : ""}
          </p>
          {hasTree ? (
            <div className="mt-2">
              <Button
                variant="ghost"
                aria-expanded={showTable}
                aria-controls={tableId}
                onClick={() => setShowTable((shown) => !shown)}
              >
                표로 보기
              </Button>
              {showTable ? <TreeTable id={tableId} tree={data.tree} /> : null}
            </div>
          ) : null}
        </>
      )}
    </Card>
  );
}
