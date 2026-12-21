import { useEffect, useRef, type CSSProperties } from "react";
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
import { OverviewBody } from "../pages/overview/OverviewBody";
import { ToolDot } from "../pages/overview/ToolDot";
import { TOOL_KEYS, TOOL_NAME } from "../pages/overview/tools";
import { PersonRow } from "../pages/people/PersonRow";
import { ToolHeads } from "../pages/people/ToolHeads";
import {
  filterPersons,
  sortPersons,
  toolColumns,
  type CellKey,
  type PersonFilter,
  type SortColumn,
  type SortState,
  type ToolChoice,
} from "../people/filter";
import { periodDays } from "../period/period";
import { ProjectsTable } from "../pages/projects/ProjectsTable";
import { filterProjects, projectRows, sortProjects, type ProjectFilter, type ProjectSort, type ProjectTool } from "../projects/rows";
import { color, palette, type ColorToken } from "../styles/tokens";
import { ForcedTheme } from "../theme";
import type { PdfScope } from "./exportPdf";

const LIGHT_TOKENS = Object.fromEntries(
  (Object.keys(color) as ColorToken[]).map((token) => [color[token].slice("var(".length, -1), palette.light[token]]),
) as CSSProperties;

export interface PeopleView {
  tool: ToolChoice;
  filter: PersonFilter;
  cell: CellKey | null;
  query: string;
  sort: SortState | null;
}

export interface ProjectsView {
  tool: ProjectTool;
  filter: ProjectFilter;
  query: string;
  sort: ProjectSort | null;
}

interface PrintViewProps {
  data: Dashboard;
  scope: PdfScope;
  people: PeopleView;
  projects: ProjectsView;
  onReady: (element: HTMLElement) => void;
}

const dotted = (day: string) => day.replace(/-/g, ".");

const PEOPLE_HEADS: [SortColumn, string][] = [
  ["js", "상태"],
  ["jl", "최근 활동"],
  ["jc", "활동 티켓"],
  ["name", "이름"],
  ["ss", "상태"],
  ["sl", "최근 활동"],
  ["sc", "활동 행"],
];

function People({ data, people }: { data: Dashboard; people: PeopleView }) {
  const rows = sortPersons(filterPersons(data.persons, people.filter, people.query, people.tool, people.cell), people.sort);
  const heads = PEOPLE_HEADS.filter(([key]) => toolColumns(people.tool).includes(key));
  return (
    <Card className="p-0">
      <TableRoot>
        <Table>
          <TableHead>
            <ToolHeads tool={people.tool} />
            <TableRow>
              {heads.map(([key, label]) => (
                <TableHeaderCell key={key} className={key === "jc" || key === "sc" ? "text-right" : ""}>
                  {label}
                </TableHeaderCell>
              ))}
            </TableRow>
          </TableHead>
          <TableBody>
            {rows.length === 0 ? (
              <TableRow>
                <TableCell colSpan={heads.length} className="py-8 text-center text-ink-3">
                  해당 인원 없음
                </TableCell>
              </TableRow>
            ) : (
              rows.map((person) => (
                <PersonRow
                  key={person.email}
                  person={person}
                  end={data.period.to}
                  tool={people.tool}
                  open
                  onToggle={() => {}}
                />
              ))
            )}
          </TableBody>
        </Table>
      </TableRoot>
    </Card>
  );
}

function Projects({ data, projects }: { data: Dashboard; projects: ProjectsView }) {
  const toolData = projects.tool === "j" ? data.tools.jira : data.tools.smartsheet;
  const toolError = projects.tool === "j" ? data.J.error : data.S.error;
  const key = projects.tool === "j" ? "jira" : "smartsheet";
  if (toolData === null) return <ErrorBox reason={toolError ?? ""} />;
  const rows = sortProjects(
    filterProjects(projectRows(toolData, projects.tool, data.period.to), projects.filter, projects.query),
    projects.sort,
  );
  return (
    <Card className="p-0">
      <div className="flex items-center gap-2 px-3 pt-3 font-semibold">
        <ToolDot tool={key} />
        {TOOL_NAME[key]}
      </div>
      <ProjectsTable tool={projects.tool} rows={rows} />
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
        <RiskTable risk={data.risk} toolMissing={data.tools.smartsheet === null} error={data.S.error} today={data.today} />
      </div>
    </>
  );
}

export function PrintView({ data, scope, people, projects, onReady }: PrintViewProps) {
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
        style={LIGHT_TOKENS}
        data-print-view={scope}
        aria-hidden="true"
        className="fixed top-0 -left-[10000px] flex w-320 flex-col gap-4 bg-page p-8 text-ink"
      >
        <header className="flex items-end justify-between">
          <div>
            <div className="text-xs font-extrabold tracking-[.14em] text-ink-3">INTERX</div>
            <h1 className="text-xl font-semibold">Jira · Smartsheet 사용률 현황</h1>
          </div>
          <div className="num text-sm text-ink-2">
            {dotted(from)} - {dotted(to)} ({periodDays(from, to)}일)
          </div>
        </header>
        <h2 className="text-xl font-semibold">개요</h2>
        {bothFailed ? failure : <OverviewBody data={data} withDetail={scope === "all"} />}
        {scope === "all" ? (
          <>
            <h2 className="text-xl font-semibold">사람별 현황</h2>
            {bothFailed ? failure : <People data={data} people={people} />}
            <h2 className="text-xl font-semibold">프로젝트별 현황</h2>
            {bothFailed ? failure : <Projects data={data} projects={projects} />}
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
