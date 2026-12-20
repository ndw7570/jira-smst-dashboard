import type { Tool, TreeNode } from "../../api/dashboard";
import { ErrorBox } from "../../components/ErrorBox";
import { useShowAll } from "../../components/ShowAll";
import { Card } from "../../components/ui/Card";
import { Table, TableBody, TableCell, TableHead, TableHeaderCell, TableRoot, TableRow } from "../../components/ui/Table";
import { agoText, fmtNum } from "../../format";
import { cx } from "../../lib/cx";
import { OpenRow } from "../../unit/OpenRow";
import { useOpenUnit } from "../../unit/unitPanelContext";
import { Legend } from "./Legend";
import { orderedStates, projectNodes, stateKey } from "./overviewMath";
import { ToolDot } from "./ToolDot";
import { TOOL_NAME, type ToolKey } from "./tools";

const UNIT_WORD: Record<ToolKey, string> = { jira: "프로젝트", smartsheet: "시트" };
const ITEM_WORD: Record<ToolKey, string> = { jira: "티켓", smartsheet: "행" };
const QUIET_WORD: Record<ToolKey, string> = { jira: "스페이스", smartsheet: "시트" };

const STATE_COLOR: Record<ToolKey, Record<string, string>> = {
  jira: { new: "bg-jira-1", indeterminate: "bg-jira", done: "bg-jira-3" },
  smartsheet: { todo: "bg-ss-1", prog: "bg-ss", done: "bg-ss-3" },
};

const LEGEND: Record<ToolKey, string[]> = {
  jira: ["bg-jira-1", "bg-jira", "bg-jira-3"],
  smartsheet: ["bg-ss-1", "bg-ss", "bg-ss-3"],
};

const SHOWN_ROWS = 5;

function StateBar({ tool, node, top }: { tool: ToolKey; node: TreeNode; top: number }) {
  const states = orderedStates(tool, node);
  const sum = states.reduce((total, state) => total + state.value, 0);
  const label = states.map((state) => `${state.name} ${fmtNum(state.value)}`).join(" · ");
  return (
    <div
      role="img"
      aria-label={label || `활동 ${fmtNum(node.value)}`}
      className="flex h-4 min-w-6 gap-[2px] overflow-hidden rounded bg-gray-100 dark:bg-gray-800"
      style={{ width: `${top === 0 ? 0 : (node.value / top) * 100}%` }}
    >
      {states.map((state) => (
        <i
          key={state.id}
          data-state={stateKey(state)}
          className={cx("block h-full", STATE_COLOR[tool][stateKey(state)] ?? "bg-other")}
          style={{ width: `${sum === 0 ? 0 : (state.value / sum) * 100}%` }}
        />
      ))}
    </div>
  );
}

function BarsTable({ tool, nodes }: { tool: ToolKey; nodes: TreeNode[] }) {
  const openUnit = useOpenUnit();
  const { visible, controlsId, toggle } = useShowAll(nodes, SHOWN_ROWS);
  const top = nodes[0]?.value ?? 0;
  return (
    <>
      <TableRoot>
        <Table>
          <TableHead>
            <TableRow>
              <TableHeaderCell>{UNIT_WORD[tool]}</TableHeaderCell>
              <TableHeaderCell className="w-[42%]">활동 · 상태</TableHeaderCell>
              <TableHeaderCell className="text-right">활동</TableHeaderCell>
              <TableHeaderCell className="text-right">참여자</TableHeaderCell>
              <TableHeaderCell>최근 활동</TableHeaderCell>
              <TableHeaderCell aria-hidden="true" />
            </TableRow>
          </TableHead>
          <TableBody id={controlsId}>
            {visible.map((node) => (
              <OpenRow key={node.id} onOpen={(row) => openUnit({ id: node.id, name: node.name }, row)}>
                <TableCell className="max-w-48 truncate" title={node.name}>
                  {node.name}
                </TableCell>
                <TableCell>
                  <StateBar tool={tool} node={node} top={top} />
                </TableCell>
                <TableCell className="num text-right">{fmtNum(node.value)}</TableCell>
                <TableCell className="num text-right">{fmtNum(node.people)}명</TableCell>
                <TableCell>{agoText(node.last_days)}</TableCell>
              </OpenRow>
            ))}
          </TableBody>
        </Table>
      </TableRoot>
      {toggle}
    </>
  );
}

interface ProjectBarsProps {
  tool: ToolKey;
  data: Tool | null;
  error: string | null;
}

export function ProjectBars({ tool, data, error }: ProjectBarsProps) {
  const title = `${TOOL_NAME[tool]} ${UNIT_WORD[tool]}`;
  const nodes = data ? projectNodes(tool, data.tree) : [];
  return (
    <Card role="region" aria-label={title} className="p-4">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <h3 className="flex items-center gap-2 font-semibold">
          <ToolDot tool={tool} />
          {title}
        </h3>
        <Legend
          className="ml-auto"
          items={[
            ...["할 일", "진행 중", "완료"].map((label, index) => ({ label, swatch: LEGEND[tool][index] })),
            { label: `· 막대 길이 = 활동 ${ITEM_WORD[tool]}` },
          ]}
        />
      </div>
      {data === null ? (
        <ErrorBox reason={error ?? ""} />
      ) : nodes.length === 0 ? (
        <p className="py-10 text-center text-sm text-gray-400">해당 데이터 없음</p>
      ) : (
        <BarsTable tool={tool} nodes={nodes} />
      )}
      {data !== null && data.quiet.length > 0 ? (
        <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
          활동 없는 {QUIET_WORD[tool]} {fmtNum(data.quiet.length)}개는 빠짐
        </p>
      ) : null}
      <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
        상태 띠 = 지금 {ITEM_WORD[tool]}의 상태 비율 · 줄을 누르면 참여자
      </p>
    </Card>
  );
}
