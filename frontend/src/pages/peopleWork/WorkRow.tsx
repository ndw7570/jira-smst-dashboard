import type { PeopleWorkTool, WorkPerson, WorkToolKey, WorkUnit } from "../../api/peopleWork";
import { Table, TableBody, TableCell, TableHead, TableHeaderCell, TableRow } from "../../components/ui/Table";
import { daysAgo, fmtNum } from "../../format";
import { ToolDot } from "../overview/ToolDot";
import { Overdue, Spark, StageBar, ToolTags } from "./parts";
import { perActiveDay, rateText, unitsByActivity } from "./work";

export const WORK_COLUMNS = 9;

const GROUP: Record<WorkToolKey, { title: string; unit: string; empty: string }> = {
  jira: { title: "Jira 스페이스", unit: "스페이스", empty: "맡은 티켓이나 활동이 있는 스페이스가 없습니다." },
  smartsheet: { title: "Smartsheet 시트", unit: "시트", empty: "활동한 시트가 없습니다." },
};

const UNIT_HEADS: Record<WorkToolKey, string[]> = {
  jira: ["맡은 티켓", "진행 단계와 완료율", "단계별 수", "기한 지남", "활동"],
  smartsheet: ["시트 전체 완료율", "활동"],
};

const LEFT_HEADS = new Set(["진행 단계와 완료율"]);

function JiraCells({ unit }: { unit: WorkUnit }) {
  return (
    <>
      <TableCell className="num text-right">{fmtCount(unit.task_total)}</TableCell>
      <TableCell>
        <StageBar stages={unit} tone="jira" rate={rateText(unit.rate)} />
      </TableCell>
      <TableCell className="text-right">{`완료 ${unit.done ?? "-"}, 진행 중 ${unit.doing ?? "-"}, 할 일 ${unit.todo ?? "-"}`}</TableCell>
      <TableCell className="text-right">
        <Overdue value={unit.overdue} />
      </TableCell>
    </>
  );
}

function fmtCount(value: number | null): string {
  return value === null ? "-" : fmtNum(value);
}

function ActivityText({ person, choice }: { person: WorkPerson; choice: PeopleWorkTool }) {
  const parts: [string, number][] = [];
  if (choice !== "smartsheet") parts.push(["티켓", person.activity_jira]);
  if (choice !== "jira") parts.push(["행", person.activity_smartsheet]);
  return (
    <>
      {parts.map(([label, value], index) => (
        <span key={label}>
          {index > 0 ? ", " : null}
          {`${label} `}
          <span className="num">{fmtNum(value)}</span>
        </span>
      ))}
    </>
  );
}

function UnitGroup({ person, tool, units }: { person: WorkPerson; tool: WorkToolKey; units: WorkUnit[] }) {
  const group = GROUP[tool];
  return (
    <section className="flex flex-col gap-2">
      <h4 className="flex items-center gap-2 text-sm font-semibold">
        <ToolDot tool={tool} />
        {`${group.title} ${units.length}개`}
      </h4>
      <div className="overflow-hidden rounded-lg border border-line bg-surface">
        <Table aria-label={`${person.name} ${group.title}`} className="border-b-0">
          <TableHead>
            <TableRow>
              <TableHeaderCell>{group.unit}</TableHeaderCell>
              {UNIT_HEADS[tool].map((head) => (
                <TableHeaderCell key={head} className={LEFT_HEADS.has(head) ? undefined : "text-right"}>
                  {head}
                </TableHeaderCell>
              ))}
            </TableRow>
          </TableHead>
          <TableBody>
            {unitsByActivity(units).map((unit) => (
              <TableRow key={unit.id}>
                <TableCell className="whitespace-normal">{unit.name}</TableCell>
                {tool === "jira" ? (
                  <JiraCells unit={unit} />
                ) : (
                  <TableCell className="num text-right">{rateText(unit.sheet_rate ?? null)}</TableCell>
                )}
                <TableCell className="num text-right">{fmtNum(unit.activity)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </section>
  );
}

function ToolPart({ person, tool }: { person: WorkPerson; tool: WorkToolKey }) {
  const units = person.units.filter((unit) => unit.tool === tool);
  if (units.length > 0) return <UnitGroup person={person} tool={tool} units={units} />;
  return <p className="py-1.5 text-sm text-ink-3">{GROUP[tool].empty}</p>;
}

function Side({ person, days, last }: { person: WorkPerson; days: number; last: string }) {
  const rows: [string, string][] = [
    ["활동한 날", `${person.active_days} / ${days}일`],
    ["활동한 날 평균", `${perActiveDay(person.activity, person.active_days)}건`],
    ["마지막 활동", last],
    ["티켓 완료율", rateText(person.rate)],
  ];
  return (
    <ul aria-label={`${person.name} 요약`} className="flex flex-col">
      {rows.map(([label, value]) => (
        <li key={label} className="flex justify-between border-b border-dashed border-line py-1.5 text-sm text-ink-2">
          <span>{label}</span>
          <b>{value}</b>
        </li>
      ))}
    </ul>
  );
}

export function WorkRow({
  person,
  choice,
  today,
  days,
  sparkMax,
  open,
  onToggle,
}: {
  person: WorkPerson;
  choice: PeopleWorkTool;
  today: string;
  days: number;
  sparkMax: number;
  open: boolean;
  onToggle: () => void;
}) {
  const detailId = `work-${person.key}`;
  const last = daysAgo(person.last_activity_day, today);
  const tools: WorkToolKey[] = choice === "all" ? ["jira", "smartsheet"] : [choice];
  return (
    <>
      <TableRow data-person={person.key} onClick={onToggle} className={open ? "cursor-pointer bg-surface-2" : "cursor-pointer hover:bg-page"}>
        <TableCell>
          <button
            type="button"
            data-name={person.name}
            aria-label={`${person.name} ${open ? "접기" : "펼치기"}`}
            aria-expanded={open}
            aria-controls={open ? detailId : undefined}
            onClick={(event) => {
              event.stopPropagation();
              onToggle();
            }}
            className="flex items-center gap-1 text-left font-semibold text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
          >
            <span aria-hidden="true" className="w-4 text-ink-3">
              {open ? "▾" : "▸"}
            </span>
            <span>{person.name}</span>
          </button>
          <div className="ml-5 text-xs text-ink-3">{person.email}</div>
        </TableCell>
        <TableCell>
          <ToolTags tools={person.tools} />
        </TableCell>
        <TableCell className="num text-right">{fmtNum(person.unit_count)}</TableCell>
        <TableCell data-testid="tasks" className="text-right">
          {person.task_total === null ? (
            <span className="num">-</span>
          ) : (
            <>
              티켓 <span className="num">{fmtNum(person.task_total)}</span>건
            </>
          )}
        </TableCell>
        <TableCell>
          <StageBar stages={person} tone="stage" rate={rateText(person.rate)} />
        </TableCell>
        <TableCell className="text-right">
          <Overdue value={person.overdue} />
        </TableCell>
        <TableCell data-testid="activity" className="text-right font-semibold text-ink">
          <ActivityText person={person} choice={choice} />
        </TableCell>
        <TableCell>
          <Spark daily={person.daily} max={sparkMax} />
        </TableCell>
        <TableCell data-testid="last">{last}</TableCell>
      </TableRow>
      {open ? (
        <TableRow id={detailId} className="bg-page">
          <TableCell colSpan={WORK_COLUMNS} className="whitespace-normal p-0">
            <div data-testid={`detail-${person.key}`} className="grid grid-cols-[220px_1fr] gap-6 py-3.5 pl-9 pr-4">
              <Side person={person} days={days} last={last} />
              <div className="flex flex-col gap-3.5">
                {tools.map((tool) => (
                  <ToolPart key={tool} person={person} tool={tool} />
                ))}
              </div>
            </div>
          </TableCell>
        </TableRow>
      ) : null}
    </>
  );
}
