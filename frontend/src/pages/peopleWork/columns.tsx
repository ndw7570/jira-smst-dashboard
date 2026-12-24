import { useId, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { WorkStage } from "../../api/peopleWork";
import { ariaSortOf, SortButton, type SortArrow } from "../../components/SortButton";
import { TableCell, TableHeaderCell } from "../../components/ui/Table";
import { dayDot, fmtNum } from "../../format";
import { cx, focusRing } from "../../lib/cx";
import { useTodayKst } from "../../period/usePeriod";
import type { WorkSort, WorkSortColumn } from "./work";

export type WorkTable = "person" | "jira" | "smartsheet" | "ticket";

export type WorkColumnKey =
  | "tasks"
  | "start"
  | "end"
  | "overdue"
  | "stages"
  | "done"
  | "priority"
  | "updated"
  | "sheetRate"
  | "activity"
  | "daily"
  | "last";

interface WorkColumn {
  key: WorkColumnKey;
  head: (phrase: string, table: WorkTable) => string;
  tip?: string;
  right: boolean;
  skip: WorkTable[];
}

export const START_TIP = "Jira 의 Start date 값입니다. 비어 있으면 티켓을 만든 날로 대신합니다. 묶음 줄은 가장 이른 날입니다.";

export const END_TIP = "Jira 의 기한입니다. 묶음 줄은 가장 늦은 날입니다. 기한이 없으면 - 로 보입니다.";

const WORK_COLUMN_LIST: WorkColumn[] = [
  { key: "tasks", head: () => "맡은 티켓", right: true, skip: ["smartsheet", "ticket"] },
  { key: "start", head: () => "시작일", tip: START_TIP, right: false, skip: ["smartsheet"] },
  { key: "end", head: () => "종료일", tip: END_TIP, right: false, skip: ["smartsheet"] },
  { key: "overdue", head: () => "기한 지남", right: true, skip: ["smartsheet"] },
  {
    key: "stages",
    head: (_phrase, table) => (table === "ticket" ? "단계" : "단계별 수와 완료율"),
    right: false,
    skip: ["smartsheet"],
  },
  { key: "done", head: () => "완료한 날", right: false, skip: ["person", "jira", "smartsheet"] },
  { key: "priority", head: () => "우선순위", right: false, skip: ["person", "jira", "smartsheet"] },
  { key: "updated", head: () => "고친 날", right: false, skip: ["person", "jira", "smartsheet"] },
  { key: "sheetRate", head: () => "시트 전체 완료율", right: true, skip: ["person", "jira", "ticket"] },
  { key: "activity", head: () => "활동", right: true, skip: ["ticket"] },
  { key: "daily", head: (phrase) => `${phrase} 활동`, right: false, skip: ["jira", "smartsheet", "ticket"] },
  { key: "last", head: () => "마지막 활동", right: false, skip: ["jira", "smartsheet", "ticket"] },
];

export function columnsFor(table: WorkTable): WorkColumn[] {
  return WORK_COLUMN_LIST.filter((column) => !column.skip.includes(table));
}

const TIP_WIDTH = 272;

export function InfoTip({ label, text, glyph, className }: { label: string; text: string; glyph: string; className?: string }) {
  const [place, setPlace] = useState<{ top: number; left: number } | null>(null);
  const descId = useId();
  const show = (target: HTMLElement) => {
    const rect = target.getBoundingClientRect();
    setPlace({ top: rect.bottom + 4, left: Math.max(8, Math.min(rect.left, window.innerWidth - TIP_WIDTH - 8)) });
  };
  const hide = () => setPlace(null);
  return (
    <>
      <button
        type="button"
        aria-label={label}
        aria-describedby={descId}
        onMouseEnter={(event) => show(event.currentTarget)}
        onMouseLeave={hide}
        onFocus={(event) => show(event.currentTarget)}
        onBlur={hide}
        onKeyDown={(event) => {
          if (event.key === "Escape") hide();
        }}
        onClick={(event) => event.stopPropagation()}
        className={cx(
          "inline-grid size-4 shrink-0 cursor-help place-items-center rounded-full text-[10px] font-bold leading-none",
          focusRing,
          className,
        )}
      >
        <span aria-hidden="true">{glyph}</span>
      </button>
      <span id={descId} hidden>
        {text}
      </span>
      {place === null
        ? null
        : createPortal(
            <div
              role="tooltip"
              style={{ top: place.top, left: place.left, width: TIP_WIDTH }}
              className="pointer-events-none fixed z-[60] whitespace-normal rounded-md border border-line bg-surface px-2 py-1.5 text-xs font-normal text-ink-2 shadow-sm"
            >
              {text}
            </div>,
            document.body,
          )}
    </>
  );
}

export interface HeadSort {
  sort: WorkSort;
  onSort: (column: WorkSortColumn) => void;
}

const SORT_BY_KEY: Partial<Record<WorkColumnKey, WorkSortColumn>> = {
  tasks: "tasks",
  start: "start",
  end: "end",
  overdue: "overdue",
  stages: "stages",
  activity: "activity",
  last: "last",
};

const SORT_BY_LEAD: Record<string, WorkSortColumn> = { 프로젝트: "projects" };

function HeadText({ head, column, sorting }: { head: string; column: WorkSortColumn | undefined; sorting?: HeadSort }) {
  if (column === undefined || sorting === undefined) return <span data-head>{head}</span>;
  return (
    <SortButton direction={arrowFor(column, sorting)} onClick={() => sorting.onSort(column)}>
      <span data-head>{head}</span>
    </SortButton>
  );
}

function arrowFor(column: WorkSortColumn | undefined, sorting: HeadSort | undefined): SortArrow {
  return sorting !== undefined && sorting.sort.column === column ? sorting.sort.direction : null;
}

function ariaSortFor(column: WorkSortColumn | undefined, sorting: HeadSort | undefined) {
  return column === undefined || sorting === undefined ? undefined : ariaSortOf(arrowFor(column, sorting));
}

export function ColumnHead({
  head,
  tip,
  right,
  column,
  sorting,
}: {
  head: string;
  tip?: string;
  right: boolean;
  column?: WorkSortColumn;
  sorting?: HeadSort;
}) {
  return (
    <TableHeaderCell aria-sort={ariaSortFor(column, sorting)} className={right ? "text-right" : undefined}>
      <span className={cx("inline-flex items-center gap-1", right && "justify-end")}>
        <HeadText head={head} column={column} sorting={sorting} />
        {tip === undefined ? null : (
          <InfoTip label={`${head} 안내`} text={tip} glyph="!" className="border border-line-strong text-ink-3" />
        )}
      </span>
    </TableHeaderCell>
  );
}

export function WorkHeads({ table, phrase, lead, sorting }: { table: WorkTable; phrase: string; lead: string[]; sorting?: HeadSort }) {
  return (
    <>
      {lead.map((head) => (
        <TableHeaderCell key={head} aria-sort={ariaSortFor(SORT_BY_LEAD[head], sorting)}>
          <HeadText head={head} column={SORT_BY_LEAD[head]} sorting={sorting} />
        </TableHeaderCell>
      ))}
      {columnsFor(table).map((column) => (
        <ColumnHead
          key={column.key}
          head={column.head(phrase, table)}
          tip={column.tip}
          right={column.right}
          column={SORT_BY_KEY[column.key]}
          sorting={sorting}
        />
      ))}
    </>
  );
}

export function WorkCells({ table, cells }: { table: WorkTable; cells: Partial<Record<WorkColumnKey, ReactNode>> }) {
  return (
    <>
      {columnsFor(table).map((column) => {
        if (!(column.key in cells)) throw new Error(`${table} 표에 ${column.key} 칸 값이 없습니다`);
        return (
          <TableCell key={column.key} className={column.right ? "text-right" : undefined}>
            {cells[column.key]}
          </TableCell>
        );
      })}
    </>
  );
}

export function CreatedMark() {
  return <InfoTip label="만든 날로 대신함" text={START_TIP} glyph="*" className="text-sm text-ink-3" />;
}

export function DayValue({ day, created = false }: { day: string | null; created?: boolean | null }) {
  const today = useTodayKst();
  if (day === null) return <span className="num">-</span>;
  return (
    <span className="inline-flex items-center gap-0.5">
      <span data-testid="day" className="num">
        {dayDot(day, today)}
      </span>
      {created === true ? <CreatedMark /> : null}
    </span>
  );
}

export const STAGE_NAME: Record<WorkStage, string> = { done: "완료", doing: "진행 중", todo: "할 일" };

const STAGE_ORDER: WorkStage[] = ["done", "doing", "todo"];

interface StageCountsOf {
  task_total: number | null;
  todo: number | null;
  doing: number | null;
  done: number | null;
}

export function StageCounts({ name, stages, onPick }: { name: string; stages: StageCountsOf; onPick: (stage: WorkStage) => void }) {
  if (stages.task_total === null || stages.task_total === 0) return null;
  return (
    <div role="group" aria-label={`${name} 단계별 수`} className="flex gap-1 text-xs">
      {STAGE_ORDER.map((stage) => {
        const count = stages[stage] ?? 0;
        return (
          <button
            key={stage}
            type="button"
            disabled={count === 0}
            onClick={(event) => {
              event.stopPropagation();
              onPick(stage);
            }}
            className={cx(
              "rounded px-1 py-0.5 text-ink-2 underline decoration-dotted underline-offset-2 hover:bg-surface-2 hover:text-ink",
              "disabled:cursor-default disabled:text-ink-faint disabled:no-underline disabled:hover:bg-transparent",
              focusRing,
            )}
          >
            {`${STAGE_NAME[stage]} ${fmtNum(count)}`}
          </button>
        );
      })}
    </div>
  );
}
