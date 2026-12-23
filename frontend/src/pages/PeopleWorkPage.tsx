import { useState } from "react";
import { usePeopleWork, type PeopleWorkSummary } from "../api/peopleWork";
import { ErrorBox } from "../components/ErrorBox";
import { SearchInput } from "../components/SearchInput";
import { Card } from "../components/ui/Card";
import { SegmentedControl, SegmentedItem } from "../components/ui/SegmentedControl";
import { Table, TableBody, TableCell, TableHead, TableHeaderCell, TableRoot, TableRow } from "../components/ui/Table";
import { fmtNum } from "../format";
import { cx, focusRing } from "../lib/cx";
import { periodDays } from "../period/period";
import { usePeriod, useTodayKst } from "../period/usePeriod";
import { sparkMax, StageLegend } from "./peopleWork/parts";
import { usePeopleWorkParams } from "./peopleWork/usePeopleWorkParams";
import { filterWork, parseSort, periodPhrase, sortWork, SORTS, TOOLS } from "./peopleWork/work";
import { WORK_COLUMNS, WorkRow } from "./peopleWork/WorkRow";

const TITLE = "사람별 업무";

const LEAD = "누가 어느 프로젝트에서 얼마나 일하고, 맡은 일을 얼마나 끝냈는지 봅니다. 사람을 누르면 프로젝트별로 펼쳐집니다.";

const selectClass = cx("min-h-9 rounded-md border border-line-strong bg-surface px-2 text-sm text-ink-2", focusRing);

function Kpi({ label, value, unit, line }: { label: string; value: string; unit: string; line: string }) {
  return (
    <Card role="region" aria-label={label} className="flex flex-col p-4">
      <h3 className="text-sm text-ink-3">{label}</h3>
      <div className="num mt-1 text-3xl font-bold tracking-tight">
        {value}
        {value === "-" ? null : <small className="ml-1 text-sm font-medium text-ink-3">{unit}</small>}
      </div>
      <div className="mt-0.5 text-xs text-ink-3">{line}</div>
    </Card>
  );
}

function Kpis({ summary, phrase }: { summary: PeopleWorkSummary; phrase: string }) {
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <Kpi label="일한 사람" value={fmtNum(summary.people_active)} unit="명" line={`${phrase}에 활동이 1건 이상`} />
      <Kpi label="맡은 작업" value={fmtNum(summary.task_total)} unit="건" line="담당자가 정해진 Jira 티켓과 Smartsheet 행" />
      <Kpi label="전체 완료율" value={summary.rate === null ? "-" : String(summary.rate)} unit="%" line="완료 ÷ 맡은 작업" />
      <Kpi label="기한 지난 작업" value={fmtNum(summary.overdue)} unit="건" line="미완료이고 기한이 오늘 전" />
    </div>
  );
}

function Basis({ phrase }: { phrase: string }) {
  return (
    <Card role="region" aria-label="기준" className="p-4 text-sm leading-7 text-ink-2">
      <h3 className="font-semibold text-ink">기준</h3>
      <p>
        맡은 작업: 담당자가 이 사람인 Jira 티켓(하위 작업 제외)과 Smartsheet 행. 진행 단계: Jira 상태 범주(할 일, 진행 중,
        완료)와 Smartsheet 상태 칸을 같은 세 단계로 나눈 것.
      </p>
      <p>
        완료율: 완료 ÷ 맡은 작업. 활동: {phrase}에 만들거나 고친 티켓과 행 수(같은 것을 여러 번 고쳐도 1건). 실제로 일한 시간이 아닙니다.
      </p>
      <p>프로젝트: 맡은 작업이 있거나 {phrase}에 활동한 Jira 스페이스와 Smartsheet 시트.</p>
    </Card>
  );
}

function reasonOf(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

export function PeopleWorkPage() {
  const period = usePeriod();
  const today = useTodayKst();
  const { tool, sort, query, setTool, setSort, setQuery } = usePeopleWorkParams();
  const work = usePeopleWork({ from: period.from, to: period.to, tool }, true);
  const [opened, setOpened] = useState<Set<string> | null>(null);
  const phrase = periodPhrase(period.from, period.to, period.preset);
  const data = work.data;
  const rows = data === undefined ? [] : sortWork(filterWork(data.people, query), sort);
  const barMax = sparkMax(data === undefined ? [] : data.people.map((person) => person.daily));
  const days = periodDays(period.from, period.to);

  if (opened === null && rows.length > 0) setOpened(new Set([rows[0].key]));

  const toggle = (key: string) =>
    setOpened((current) => {
      const next = new Set(current ?? []);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  return (
    <section className="flex min-w-0 flex-col gap-4">
      <div>
        <h2 className="text-xl font-semibold">{TITLE}</h2>
        <p className="mt-1 text-sm text-ink-3">{LEAD}</p>
      </div>
      {data === undefined ? (
        work.isError ? (
          <ErrorBox reason={reasonOf(work.error)} />
        ) : (
          <p className="text-sm text-ink-3">불러오는 중</p>
        )
      ) : (
        <>
          <Kpis summary={data.summary} phrase={phrase} />
          <div className="flex flex-wrap items-center gap-3">
            <SegmentedControl role="group" aria-label="도구">
              {TOOLS.map(([key, label]) => (
                <SegmentedItem key={key} pressed={tool === key} onClick={() => setTool(key)}>
                  {label}
                </SegmentedItem>
              ))}
            </SegmentedControl>
            <SearchInput
              aria-label="이름, 이메일 검색"
              placeholder="이름, 이메일 검색"
              value={query}
              onCommit={setQuery}
              className="w-60 rounded-md border border-line-strong bg-surface px-3 py-1.5 text-sm"
            />
            <select
              aria-label="정렬"
              value={sort}
              onChange={(event) => setSort(parseSort(event.target.value))}
              className={selectClass}
            >
              {SORTS.map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
            <StageLegend />
          </div>
          <Card className="p-0">
            <TableRoot>
              <Table aria-label={TITLE} className="min-w-[1180px]">
                <TableHead>
                  <TableRow>
                    <TableHeaderCell>이름</TableHeaderCell>
                    <TableHeaderCell>도구</TableHeaderCell>
                    <TableHeaderCell className="text-right">프로젝트</TableHeaderCell>
                    <TableHeaderCell className="text-right">맡은 작업</TableHeaderCell>
                    <TableHeaderCell>진행 단계와 완료율</TableHeaderCell>
                    <TableHeaderCell className="text-right">기한 지남</TableHeaderCell>
                    <TableHeaderCell className="text-right">활동</TableHeaderCell>
                    <TableHeaderCell>{`${phrase} 활동`}</TableHeaderCell>
                    <TableHeaderCell>마지막 활동</TableHeaderCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {rows.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={WORK_COLUMNS} className="py-8 text-center text-ink-3">
                        {query.trim() === ""
                          ? "맡은 작업이나 활동이 있는 사람이 없습니다."
                          : `「${query}」에 맞는 사람이 없습니다. 이름이나 이메일 일부로 찾아 보세요.`}
                      </TableCell>
                    </TableRow>
                  ) : (
                    rows.map((person) => (
                      <WorkRow
                        key={person.key}
                        person={person}
                        choice={tool}
                        today={today}
                        days={days}
                        sparkMax={barMax}
                        open={opened?.has(person.key) ?? false}
                        onToggle={() => toggle(person.key)}
                      />
                    ))
                  )}
                </TableBody>
              </Table>
            </TableRoot>
          </Card>
          <Basis phrase={phrase} />
        </>
      )}
    </section>
  );
}
