import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import type { Dashboard } from "../api/dashboard";
import { Criteria } from "../components/Criteria";
import { ErrorBox } from "../components/ErrorBox";
import { Card } from "../components/ui/Card";
import { Table, TableBody, TableCell, TableHead, TableHeaderCell, TableRoot, TableRow } from "../components/ui/Table";
import { DailyBars } from "../pages/activity/DailyBars";
import { QuietList } from "../pages/activity/QuietList";
import { RiskTable } from "../pages/activity/RiskTable";
import { TopBars } from "../pages/activity/TopBars";
import { AccountCard } from "../pages/overview/AccountCard";
import { ItemsCard } from "../pages/overview/ItemsCard";
import { LevelTable } from "../pages/overview/LevelTable";
import { NoticeLine } from "../pages/overview/NoticeLine";
import { ReclaimCard } from "../pages/overview/ReclaimCard";
import { ReclaimDetail } from "../pages/overview/ReclaimDetail";
import { ToolDot } from "../pages/overview/ToolDot";
import { TOOL_KEYS } from "../pages/overview/tools";
import { TreemapCard } from "../pages/overview/TreemapCard";
import { PersonRow } from "../pages/people/PersonRow";
import { filterPersons, sortPersons, type PersonFilter, type SortState } from "../people/filter";
import { periodDays } from "../period/period";
import { ForcedTheme } from "../theme";
import type { PdfScope } from "./exportPdf";

export interface PeopleView {
  filter: PersonFilter;
  query: string;
  sort: SortState | null;
}

interface PrintViewProps {
  data: Dashboard;
  scope: PdfScope;
  people: PeopleView;
  onReady: (element: HTMLElement) => void;
}

const dotted = (day: string) => day.replace(/-/g, ".");

const PEOPLE_HEADS = ["상태", "최근 활동", "활동 티켓", "이름", "상태", "최근 활동", "활동 행"];

function Overview({ data, scope }: { data: Dashboard; scope: PdfScope }) {
  const { tools } = data;
  const errors = { jira: data.J.error, smartsheet: data.S.error };
  return (
    <>
      <NoticeLine tools={tools} from={data.period.from} />
      <div className="grid grid-cols-4 gap-4">
        <AccountCard tool="jira" data={tools.jira} error={errors.jira} />
        <AccountCard tool="smartsheet" data={tools.smartsheet} error={errors.smartsheet} />
        <ReclaimCard total={data.reclaim_total} tools={tools} />
        <ItemsCard tools={tools} />
      </div>
      <div className="grid grid-cols-2 gap-4">
        {TOOL_KEYS.map((tool) => (
          <TreemapCard key={tool} tool={tool} data={tools[tool]} error={errors[tool]} />
        ))}
      </div>
      <div className="grid grid-cols-2 items-start gap-4">
        <LevelTable tools={tools} />
        {scope === "all" ? <ReclaimDetail data={data} /> : null}
      </div>
    </>
  );
}

function People({ data, people }: { data: Dashboard; people: PeopleView }) {
  const rows = sortPersons(filterPersons(data.persons, people.filter, people.query), people.sort);
  return (
    <Card className="p-0">
      <TableRoot>
        <Table>
          <TableHead>
            <TableRow>
              <TableHeaderCell colSpan={3} className="border-t-2 border-t-jira">
                <ToolDot tool="jira" /> Jira
              </TableHeaderCell>
              <TableHeaderCell className="border-t-2 border-t-transparent" />
              <TableHeaderCell colSpan={3} className="border-t-2 border-t-ss">
                <ToolDot tool="smartsheet" /> Smartsheet
              </TableHeaderCell>
            </TableRow>
            <TableRow>
              {PEOPLE_HEADS.map((label, index) => (
                <TableHeaderCell key={index} className={index === 2 || index === 6 ? "text-right" : ""}>
                  {label}
                </TableHeaderCell>
              ))}
            </TableRow>
          </TableHead>
          <TableBody>
            {rows.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="py-8 text-center text-gray-500">
                  해당 인원 없음
                </TableCell>
              </TableRow>
            ) : (
              rows.map((person) => (
                <PersonRow key={person.email} person={person} end={data.period.to} open onToggle={() => {}} />
              ))
            )}
          </TableBody>
        </Table>
      </TableRoot>
    </Card>
  );
}

function Activity({ data }: { data: Dashboard }) {
  const errors = { jira: data.J.error, smartsheet: data.S.error };
  return (
    <>
      <div className="grid grid-cols-2 gap-4">
        {TOOL_KEYS.map((tool) => (
          <TopBars key={tool} tool={tool} top={data.tools[tool]?.top ?? null} error={errors[tool]} />
        ))}
      </div>
      <div className="grid grid-cols-2 gap-4">
        {TOOL_KEYS.map((tool) => (
          <DailyBars key={tool} tool={tool} daily={data.tools[tool]?.daily ?? null} error={errors[tool]} />
        ))}
      </div>
      <div className="grid grid-cols-2 items-start gap-4">
        {TOOL_KEYS.map((tool) => (
          <QuietList key={tool} tool={tool} quiet={data.tools[tool]?.quiet ?? null} error={errors[tool]} />
        ))}
      </div>
      <div className="grid grid-cols-2 items-start gap-4">
        <RiskTable risk={data.risk} toolMissing={data.tools.smartsheet === null} error={data.S.error} />
      </div>
    </>
  );
}

export function PrintView({ data, scope, people, onReady }: PrintViewProps) {
  const ref = useRef<HTMLDivElement>(null);
  const bothFailed = data.J.error !== null && data.S.error !== null;
  const { from, to } = data.period;
  const failure = <ErrorBox reason="두 도구 모두 조회 실패" />;

  useEffect(() => {
    if (!ref.current) throw new Error("PrintView root is missing");
    ref.current.setAttribute("inert", "");
    onReady(ref.current);
  }, [onReady]);

  return createPortal(
    <ForcedTheme.Provider value="light">
      <div
        ref={ref}
        data-theme="light"
        data-print-view={scope}
        aria-hidden="true"
        className="fixed top-0 -left-[10000px] flex w-[1280px] flex-col gap-4 bg-gray-50 p-8 text-gray-900"
      >
        <header className="flex items-end justify-between">
          <div>
            <div className="text-xs font-extrabold tracking-[.14em] text-gray-500">INTERX</div>
            <h1 className="text-xl font-semibold">Jira · Smartsheet 사용률 현황</h1>
          </div>
          <div className="num text-sm text-gray-600">
            {dotted(from)} - {dotted(to)} ({periodDays(from, to)}일)
          </div>
        </header>
        <h2 className="text-xl font-semibold">개요</h2>
        {bothFailed ? failure : <Overview data={data} scope={scope} />}
        {scope === "all" ? (
          <>
            <h2 className="text-xl font-semibold">사람별 현황</h2>
            {bothFailed ? failure : <People data={data} people={people} />}
          </>
        ) : null}
        <h2 className="text-xl font-semibold">활용 현황</h2>
        {bothFailed ? failure : <Activity data={data} />}
        <h2 className="text-xl font-semibold">판단 기준</h2>
        <Card>
          <Criteria expanded />
        </Card>
      </div>
    </ForcedTheme.Provider>,
    document.body,
  );
}
