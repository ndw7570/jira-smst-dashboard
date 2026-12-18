import { useId, useState, type ReactNode } from "react";
import type { Dashboard, Reclaim } from "../../api/dashboard";
import { ErrorBox } from "../../components/ErrorBox";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { Table, TableBody, TableCell, TableHead, TableHeaderCell, TableRoot, TableRow } from "../../components/ui/Table";
import { daysAgo, fmtNum, md, mdDot, reasonKo, reclaimDay } from "../../format";
import { cx } from "../../lib/cx";
import { ToolDot } from "./ToolDot";
import { TOOL_KEYS, TOOL_NAME, type ToolKey } from "./tools";

const SHOWN_ROWS = 5;

function ListTable({ title, heads, rows }: { title: string; heads: string[]; rows: ReactNode[][] }) {
  const [all, setAll] = useState(false);
  const bodyId = useId();
  const visible = all ? rows : rows.slice(0, SHOWN_ROWS);
  return (
    <div className="min-w-0">
      <h5 className="mb-1 text-xs font-medium text-gray-600 dark:text-gray-300">{title}</h5>
      <TableRoot>
        <Table>
          <TableHead>
            <TableRow>
              {heads.map((head) => (
                <TableHeaderCell key={head}>{head}</TableHeaderCell>
              ))}
            </TableRow>
          </TableHead>
          <TableBody id={bodyId}>
            {visible.length === 0 ? (
              <TableRow>
                <TableCell colSpan={heads.length} className="text-center text-gray-400">
                  없음
                </TableCell>
              </TableRow>
            ) : (
              visible.map((cells, index) => (
                <TableRow key={index}>
                  {cells.map((cell, column) => (
                    <TableCell key={column}>{cell}</TableCell>
                  ))}
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </TableRoot>
      {rows.length > SHOWN_ROWS ? (
        <Button
          variant="ghost"
          className="mt-1"
          aria-expanded={all}
          aria-controls={bodyId}
          onClick={() => setAll((shown) => !shown)}
        >
          모두 보기
        </Button>
      ) : null}
    </div>
  );
}

const CELLS: { label: string; value: (reclaim: Reclaim) => number | null }[] = [
  { label: "회수 대상", value: (reclaim) => reclaim.target },
  { label: "회수", value: (reclaim) => reclaim.reclaimed },
  { label: "신규", value: (reclaim) => reclaim.new },
  { label: "남은 대상", value: (reclaim) => reclaim.remaining },
];

function ToolReclaim({ tool, reclaim, error, end }: { tool: ToolKey; reclaim: Reclaim | null; error: string | null; end: string }) {
  const name = TOOL_NAME[tool];
  return (
    <section aria-label={`${name} 회수`}>
      <h4 className="mb-2 flex items-center gap-2 text-sm font-medium">
        <ToolDot tool={tool} />
        {name}
      </h4>
      {reclaim === null ? (
        <ErrorBox reason={error ?? ""} />
      ) : (
        <>
          <dl className="grid grid-cols-4 gap-3">
            {CELLS.map((cell) => {
              const value = cell.value(reclaim);
              return (
                <div key={cell.label}>
                  <dt className="text-xs text-gray-500 dark:text-gray-400">{cell.label}</dt>
                  <dd className={cx("num text-xl font-semibold", value === null && "text-gray-300 dark:text-gray-600")}>
                    {fmtNum(value)}
                  </dd>
                </div>
              );
            })}
          </dl>
          {reclaim.note ? (
            <p className="mt-3 rounded-lg border border-dashed border-gray-300 px-3 py-2 text-xs text-gray-500 dark:border-gray-600 dark:text-gray-400">
              {reclaim.note}
            </p>
          ) : null}
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <ListTable
              title="회수 계정"
              heads={["이름", "회수일", "사유", "최근 활동"]}
              rows={reclaim.reclaimed_list.map((item) => [
                item.name,
                <span className="num">{reclaimDay(item)}</span>,
                reasonKo(item.reason),
                daysAgo(item.last, end),
              ])}
            />
            <ListTable
              title="신규 계정"
              heads={["이름", "들어온 날"]}
              rows={reclaim.new_list.map((item) => [item.name, <span className="num">{item.day === null ? "-" : md(item.day)}</span>])}
            />
          </div>
        </>
      )}
    </section>
  );
}

export function ReclaimDetail({ data }: { data: Dashboard }) {
  const errors = { jira: data.J.error, smartsheet: data.S.error };
  return (
    <Card role="region" aria-label="계정 회수 상세">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-sm font-medium text-gray-600 dark:text-gray-300">계정 회수 상세</h3>
        <span className="num text-xs text-gray-400">
          직전 {mdDot(data.prev.from)}-{mdDot(data.prev.to)} / 조회 {mdDot(data.period.from)}-{mdDot(data.period.to)}
        </span>
      </div>
      <div className="space-y-6">
        {TOOL_KEYS.map((tool) => (
          <ToolReclaim
            key={tool}
            tool={tool}
            reclaim={data.tools[tool]?.reclaim ?? null}
            error={errors[tool]}
            end={data.period.to}
          />
        ))}
      </div>
    </Card>
  );
}
