import { useIsFetching } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import { dashboardRoot, referenceTime, useDashboard, type Dashboard, type Person, type Tool } from "../api/dashboard";
import { useMe } from "../auth/useMe";
import { ErrorBox } from "../components/ErrorBox";
import { Table, TableBody, TableCell, TableHead, TableHeaderCell, TableRoot, TableRow } from "../components/ui/Table";
import { fmtNum } from "../format";
import { cx } from "../lib/cx";
import { kstStamp } from "../lib/format";
import { ChartBox } from "../pages/activity/ChartBox";
import { monthlyAccountsOption } from "../pages/activity/barOptions";
import { OverviewBody } from "../pages/overview/OverviewBody";
import { crossCounts, totalsOf } from "../pages/overview/overviewMath";
import { ToolDot } from "../pages/overview/ToolDot";
import { TOOL_KEYS, TOOL_NAME, type ToolKey } from "../pages/overview/tools";
import { COLUMN_LABEL, columnClass } from "../pages/people/columns";
import { ToolCell, type ToolColumn } from "../pages/people/PersonRow";
import { ToolHeads } from "../pages/people/ToolHeads";
import { ProjectsTable } from "../pages/projects/ProjectsTable";
import { columnOrder } from "../people/filter";
import { usePeriod } from "../period/usePeriod";
import { projectRows } from "../projects/rows";
import { color, palette, type ColorToken } from "../styles/tokens";
import { ForcedTheme, type Theme } from "../theme";
import { UnitPanelContext } from "../unit/unitPanelContext";
import { maskDashboard } from "./mask";
import { parseReportKind } from "./reportKind";

export const REPORT_TITLE = "Jira와 Smartsheet 사용 현황 보고서";
export const SUMMARY_TITLE = "Jira와 Smartsheet 사용 현황 요약보고";

const PRINT_DELAY_MS = 500;
const LIST_LIMIT = 10;
const SUMMARY_TOP = 5;

const WHITE = "#FFFFFF";
const BLACK = "#000000";

const REPORT_PALETTE: Record<ColorToken, string> = {
  ...palette.light,
  backdrop: WHITE,
  page: WHITE,
  surface: WHITE,
  ink: BLACK,
  ink2: BLACK,
  inkFaint: palette.light.ink3,
};

const REPORT_TOKENS = Object.fromEntries(
  (Object.keys(color) as ColorToken[]).map((token) => [color[token].slice("var(".length, -1), REPORT_PALETTE[token]]),
) as CSSProperties;

const PRINT_CSS = `
@page {
  size: A4 portrait;
  margin: 16mm;
  @bottom-left { content: "내부용"; font-size: 9pt; color: ${BLACK}; }
  @bottom-right { content: counter(page) " / " counter(pages); font-size: 9pt; color: ${BLACK}; }
}
html, body { background: ${WHITE} !important; }
[data-report] { print-color-adjust: exact; -webkit-print-color-adjust: exact; }
[data-report] .whitespace-nowrap, [data-report] .truncate { white-space: normal; overflow: visible; text-overflow: clip; }
[data-report] .overflow-auto, [data-report] .overflow-y-auto { overflow: visible; max-height: none; }
[data-report] [role="region"], [data-report] tr { break-inside: avoid; }
[data-report] thead { display: table-header-group; }
[data-report] td, [data-report] th { word-break: keep-all; }
[data-report] h2, [data-report] h3 { break-after: avoid; }
[data-report] svg { max-width: 100%; }
@media print { [data-report] { width: auto; padding: 0; } }
`;

const ITEM_WORD: Record<ToolKey, string> = { jira: "티켓", smartsheet: "행" };
const UNIT_WORD: Record<ToolKey, string> = { jira: "스페이스", smartsheet: "시트" };
const UNIT_LEVEL: Record<ToolKey, "space" | "sheet"> = { jira: "space", smartsheet: "sheet" };
const PEOPLE_COLUMNS = columnOrder("both", false);

const noPanel = () => {};

const toolsOf = (data: Dashboard) =>
  TOOL_KEYS.flatMap((key) => {
    const tool = data.tools[key];
    return tool === null ? [] : [{ key, tool }];
  });

function stamp(ms: number) {
  const { day, time } = kstStamp(ms);
  return `${day} ${time}`;
}

function rateText(part: number, whole: number) {
  if (whole === 0) return "";
  return `(${Math.floor((part * 2000 + whole) / (whole * 2)) / 10}%)`;
}

function usePrintOnce(ready: boolean) {
  const printed = useRef(false);
  useEffect(() => {
    if (!ready) return;
    const timer = window.setTimeout(() => {
      if (printed.current) return;
      printed.current = true;
      window.print();
    }, PRINT_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [ready]);
}

function Section({ id, title, summary, children }: { id: string; title: string; summary: string[]; children: ReactNode }) {
  const headingId = `report-section-${id}`;
  return (
    <section aria-labelledby={headingId} className="flex min-w-0 flex-col gap-4">
      <h2 id={headingId} className="border-b-2 border-ink pb-1 text-lg font-semibold">
        {title}
      </h2>
      {summary.length ? <p className="text-sm">{summary.join(" ")}</p> : null}
      {children}
    </section>
  );
}

function ListTable({ label, heads, rows, right = [] }: { label: string; heads: string[]; rows: ReactNode[][]; right?: number[] }) {
  const cut = rows.length - LIST_LIMIT;
  const align = (column: number) => (right.includes(column) ? "text-right" : undefined);
  return (
    <div className="flex flex-col gap-1">
      <h3 className="text-sm font-semibold">{label}</h3>
      {rows.length === 0 ? (
        <p className="text-sm text-ink-3">없음</p>
      ) : (
        <TableRoot>
          <Table aria-label={label}>
            <TableHead>
              <TableRow>
                {heads.map((head, column) => (
                  <TableHeaderCell key={head} className={align(column)}>
                    {head}
                  </TableHeaderCell>
                ))}
              </TableRow>
            </TableHead>
            <TableBody>
              {rows.slice(0, LIST_LIMIT).map((cells, index) => (
                <TableRow key={index}>
                  {cells.map((cell, column) => (
                    <TableCell key={column} className={align(column)}>
                      {cell}
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableRoot>
      )}
      {cut > 0 ? <p className="text-xs text-ink-3">외 {fmtNum(cut)}건</p> : null}
    </div>
  );
}

function ToolTitle({ tool }: { tool: ToolKey }) {
  return (
    <h3 className="flex items-center gap-2 font-semibold">
      <ToolDot tool={tool} />
      {TOOL_NAME[tool]}
    </h3>
  );
}

function overviewSummary(data: Dashboard): string[] {
  const tools = toolsOf(data);
  const accounts = tools.reduce((sum, { tool }) => sum + tool.accounts, 0);
  const used = tools.reduce((sum, { tool }) => sum + tool.used, 0);
  const total = data.reclaim_total;
  return [
    `계정 ${fmtNum(accounts)} 중 이용자 ${fmtNum(used)}명${rateText(used, accounts)}이 썼습니다.`,
    `회수 ${fmtNum(total.reclaimed)}, 신규 ${fmtNum(total.new)}, 남은 대상 ${fmtNum(total.remaining)}입니다.`,
  ];
}

function activitySummary(data: Dashboard): string[] {
  const tools = toolsOf(data);
  const items = tools.map(({ key, tool }) => `${TOOL_NAME[key]} ${ITEM_WORD[key]} ${fmtNum(tool.items)}건`);
  const quiet = tools.map(({ key, tool }) => `${TOOL_NAME[key]} ${UNIT_WORD[key]} ${fmtNum(tool.quiet.length)}개`);
  const risks = [
    data.risk_jira === null ? null : `Jira 주의 티켓은 ${fmtNum(data.risk_jira.length)}건`,
    data.risk === null ? null : `Smartsheet 리스크 표시 작업은 ${fmtNum(data.risk.length)}건`,
  ].filter((part) => part !== null);
  const risk = risks.length ? `이고 ${risks.join(", ")}` : "";
  return [`${items.join(", ")}이 활동했습니다.`, `활동 없는 단위는 ${quiet.join(", ")}${risk}입니다.`];
}

function projectSummary(data: Dashboard): string[] {
  const parts = toolsOf(data).flatMap(({ key, tool }) => {
    const level = tool.levels.find((item) => item.key === UNIT_LEVEL[key]);
    if (level === undefined) return [];
    const name = `${TOOL_NAME[key]} ${UNIT_WORD[key]}`;
    return [level.total === null ? `${name} ${fmtNum(level.active)}개` : `${name} ${fmtNum(level.total)}개 중 ${fmtNum(level.active)}개`];
  });
  return parts.length ? [`${parts.join(", ")}가 조회 기간에 활동했습니다.`] : [];
}

function peopleSummary(data: Dashboard): string[] {
  const unused = toolsOf(data).map(({ key, tool }) => `${TOOL_NAME[key]} ${fmtNum(tool.unused)}`);
  return [`이용자 ${fmtNum(data.persons.length)}명입니다.`, `미사용 계정은 ${unused.join(", ")}입니다.`, "이름은 가렸습니다."];
}

function ToolActivity({ data, tool, kind }: { data: Dashboard; tool: Tool | null; kind: ToolKey }) {
  const error = kind === "jira" ? data.J.error : data.S.error;
  const unit = UNIT_WORD[kind];
  return (
    <div className="flex flex-col gap-3">
      <ToolTitle tool={kind} />
      {tool === null ? (
        <ErrorBox reason={error ?? ""} />
      ) : (
        <>
          <ListTable
            label={`${TOOL_NAME[kind]} 상위 ${unit}`}
            heads={["순위", unit, "활동 건수"]}
            right={[0, 2]}
            rows={tool.top.map((item, index) => [index + 1, item.name, fmtNum(item.value)])}
          />
          <ListTable
            label={`${TOOL_NAME[kind]} 활동 없는 ${unit}`}
            heads={kind === "jira" ? [unit, "마지막 활동"] : [unit, "워크스페이스", "마지막 활동"]}
            rows={tool.quiet.map((item) => {
              const last = item.last_day ?? "기록 없음";
              return kind === "jira" ? [item.name, last] : [item.name, item.workspace ?? "-", last];
            })}
          />
        </>
      )}
    </div>
  );
}

function Activity({ data }: { data: Dashboard }) {
  return (
    <>
      {TOOL_KEYS.map((key) => (
        <ToolActivity key={key} data={data} tool={data.tools[key]} kind={key} />
      ))}
      {data.risk_jira === null ? null : (
        <ListTable
          label="Jira 주의 티켓"
          heads={["티켓", "프로젝트", "담당", "기한", "지난 일수", "우선순위"]}
          right={[4]}
          rows={data.risk_jira.map((row) => [
            `${row.key} ${row.summary}`,
            row.project,
            row.assignee || "-",
            row.due ?? "-",
            row.overdue_days === null ? "-" : `${fmtNum(row.overdue_days)}일`,
            row.priority ?? "-",
          ])}
        />
      )}
      {data.risk === null ? null : (
        <ListTable
          label="Smartsheet 리스크 표시 작업"
          heads={["작업", "시트", "담당", "R/O", "마지막 수정"]}
          rows={data.risk.map((row) => [row.t || "-", row.sh, row.as || "-", row.ro || "-", row.m ?? "-"])}
        />
      )}
    </>
  );
}

function Projects({ data }: { data: Dashboard }) {
  return (
    <>
      {TOOL_KEYS.map((key) => {
        const tool = data.tools[key];
        const error = key === "jira" ? data.J.error : data.S.error;
        return (
          <div key={key} className="flex flex-col gap-2">
            <ToolTitle tool={key} />
            {tool === null ? (
              <ErrorBox reason={error ?? ""} />
            ) : (
              <ProjectsTable tool={key === "jira" ? "j" : "s"} rows={projectRows(tool, key === "jira" ? "j" : "s", data.period.to)} />
            )}
          </div>
        );
      })}
    </>
  );
}

function PersonLine({ person, end }: { person: Person; end: string }) {
  return (
    <TableRow>
      {PEOPLE_COLUMNS.map((column) =>
        column === "name" ? (
          <TableCell key={column} className="font-medium">
            {person.name}
          </TableCell>
        ) : (
          <ToolCell key={column} column={column as ToolColumn} person={person} end={end} mirrored={false} />
        ),
      )}
    </TableRow>
  );
}

function People({ data }: { data: Dashboard }) {
  return (
    <TableRoot>
      <Table aria-label="이용자별 현황">
        <TableHead>
          <ToolHeads tool="both" mirrored={false} />
          <TableRow>
            {PEOPLE_COLUMNS.map((column) => (
              <TableHeaderCell key={column} className={columnClass(column, false)}>
                {COLUMN_LABEL[column]}
              </TableHeaderCell>
            ))}
          </TableRow>
        </TableHead>
        <TableBody>
          {data.persons.length === 0 ? (
            <TableRow>
              <TableCell colSpan={PEOPLE_COLUMNS.length} className="text-center text-ink-3">
                해당 인원 없음
              </TableCell>
            </TableRow>
          ) : (
            data.persons.map((person, index) => <PersonLine key={index} person={person} end={data.period.to} />)
          )}
        </TableBody>
      </Table>
    </TableRoot>
  );
}

function Figures({ items, className }: { items: [string, string][]; className: string }) {
  return (
    <dl className={cx("grid gap-3", className)}>
      {items.map(([label, value]) => (
        <div key={label} className="flex flex-col gap-1 rounded-md border border-line p-3">
          <dt className="text-sm text-ink-3">{label}</dt>
          <dd className="num text-2xl font-bold tracking-tight">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function KeyNumbers({ data }: { data: Dashboard }) {
  const totals = totalsOf(data.tools);
  const idlePeople = crossCounts(data.persons).none;
  const lines = [...overviewSummary(data), ...activitySummary(data)];
  return (
    <>
      <Figures
        items={[
          ["전체 계정 사용률", `${totals.rate}%`],
          ["미사용 계정", fmtNum(totals.unused)],
          ["미사용자(조회 기간)", `${fmtNum(idlePeople)}명`],
          ["활동 건수", fmtNum(totals.items)],
          ["회수", fmtNum(data.reclaim_total.reclaimed)],
        ]}
        className="grid-cols-5"
      />
      <div className="flex flex-col gap-1 text-sm">
        {lines.map((line) => (
          <p key={line}>{line}</p>
        ))}
      </div>
    </>
  );
}

function MonthlyAccounts({ data }: { data: Dashboard }) {
  const tools = useMemo(
    () => toolsOf(data).flatMap(({ key, tool }) => (tool.seat_months.length ? [{ tool: key, months: tool.seat_months }] : [])),
    [data],
  );
  const build = useCallback((theme: Theme) => monthlyAccountsOption(tools, theme), [tools]);
  if (tools.length === 0) return <p className="py-6 text-center text-sm text-ink-3">해당 데이터 없음</p>;
  return <ChartBox label="월별 계정 수 그림" build={build} height="h-64" />;
}

function TopProjects({ data }: { data: Dashboard }) {
  return (
    <>
      {TOOL_KEYS.map((key) => {
        const tool = data.tools[key];
        const error = key === "jira" ? data.J.error : data.S.error;
        const unit = UNIT_WORD[key];
        return tool === null ? (
          <div key={key} className="flex flex-col gap-2">
            <ToolTitle tool={key} />
            <ErrorBox reason={error ?? ""} />
          </div>
        ) : (
          <ListTable
            key={key}
            label={`${TOOL_NAME[key]} 상위 ${unit}`}
            heads={["순위", unit, "활동 건수"]}
            right={[0, 2]}
            rows={tool.top.slice(0, SUMMARY_TOP).map((item, index) => [index + 1, item.name, fmtNum(item.value)])}
          />
        );
      })}
    </>
  );
}

function RiskCounts({ data }: { data: Dashboard }) {
  const count = (value: number | null | undefined) => (value === null || value === undefined ? "-" : `${fmtNum(value)}건`);
  return (
    <Figures
      items={[
        ["Jira 주의 티켓", count(data.risk_jira?.length)],
        ["기한 지난 미완료", count(data.risk_jira_total?.overdue_open)],
        ["Smartsheet 리스크 표시 작업", count(data.risk?.length)],
      ]}
      className="grid-cols-3"
    />
  );
}

function Head({ data, madeAt, username, title }: { data: Dashboard; madeAt: number; username: string | null; title: string }) {
  const at = referenceTime({ J: data.J, S: data.S });
  const lines: [string, string][] = [
    ["기간", `${data.period.from} ~ ${data.period.to} (${data.period.days}일)`],
    ["만든 일시", stamp(madeAt)],
    ...(username === null ? [] : ([["만든 ID", username || "-"]] as [string, string][])),
    ["데이터 기준", at === null ? "-" : stamp(at)],
  ];
  return (
    <header data-testid="report-head" className="flex flex-col gap-2 border-b border-line-strong pb-4">
      <div className="text-xs font-extrabold tracking-[.14em] text-ink-3">INTERX</div>
      <h1 className="text-xl font-semibold">{title}</h1>
      <div className="grid grid-cols-2 gap-x-6 gap-y-1 text-sm">
        {lines.map(([label, value]) => (
          <p key={label}>
            <span className="text-ink-3">{label}</span> <span className="num">{value}</span>
          </p>
        ))}
      </div>
    </header>
  );
}

function ReportPage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <article
      aria-label={title}
      data-report=""
      data-theme="light"
      style={REPORT_TOKENS}
      className="mx-auto flex w-[178mm] max-w-full flex-col gap-8 bg-page px-0 py-8 text-ink"
    >
      {children}
    </article>
  );
}

const bothFailedOf = (data: Dashboard) => data.tools.jira === null && data.tools.smartsheet === null;

const FAILURE = <ErrorBox reason="두 도구 모두 조회 실패" />;

function SummaryReport({ data, madeAt }: { data: Dashboard; madeAt: number }) {
  const bothFailed = bothFailedOf(data);
  return (
    <ReportPage title={SUMMARY_TITLE}>
      <Head data={data} madeAt={madeAt} username={null} title={SUMMARY_TITLE} />
      <Section id="key" title="핵심 숫자" summary={[]}>
        {bothFailed ? FAILURE : <KeyNumbers data={data} />}
      </Section>
      <Section id="months" title="월별 계정 수" summary={[]}>
        {bothFailed ? FAILURE : <MonthlyAccounts data={data} />}
      </Section>
      <Section id="top" title="활동 상위 프로젝트" summary={[]}>
        {bothFailed ? FAILURE : <TopProjects data={data} />}
      </Section>
      <Section id="risk" title="리스크 건수" summary={[]}>
        {bothFailed ? FAILURE : <RiskCounts data={data} />}
      </Section>
    </ReportPage>
  );
}

function FullReport({ data, madeAt, username }: { data: Dashboard; madeAt: number; username: string }) {
  const bothFailed = bothFailedOf(data);
  const summary = (make: (data: Dashboard) => string[]) => (bothFailed ? [] : make(data));
  return (
    <ReportPage title={REPORT_TITLE}>
      <Head data={data} madeAt={madeAt} username={username} title={REPORT_TITLE} />
      <Section id="key" title="핵심 숫자" summary={[]}>
        {bothFailed ? FAILURE : <KeyNumbers data={data} />}
      </Section>
      <Section id="1" title="1. 개요" summary={summary(overviewSummary)}>
        {bothFailed ? FAILURE : <OverviewBody data={data} withDetail />}
      </Section>
      <Section id="2" title="2. 활용 현황" summary={summary(activitySummary)}>
        {bothFailed ? FAILURE : <Activity data={data} />}
      </Section>
      <Section id="3" title="3. 프로젝트 현황" summary={summary(projectSummary)}>
        {bothFailed ? FAILURE : <Projects data={data} />}
      </Section>
      <Section id="4" title="4. 이용자별 현황" summary={summary(peopleSummary)}>
        {bothFailed ? FAILURE : <People data={data} />}
      </Section>
    </ReportPage>
  );
}

export function PrintPage() {
  const period = usePeriod();
  const dashboard = useDashboard(period);
  const username = useMe().data?.username ?? "";
  const [params] = useSearchParams();
  const kind = parseReportKind(params.get("kind"));
  const fetching = useIsFetching({ queryKey: dashboardRoot });
  const [madeAt] = useState(() => Date.now());
  const data = useMemo(() => (dashboard.data === undefined ? undefined : maskDashboard(dashboard.data)), [dashboard.data]);
  usePrintOnce(data !== undefined && fetching === 0);

  if (dashboard.error) return <ErrorBox reason={dashboard.error.message} />;
  if (data === undefined) return <p role="status">불러오는 중</p>;
  return (
    <ForcedTheme.Provider value="light">
      <UnitPanelContext.Provider value={noPanel}>
        <style>{PRINT_CSS}</style>
        {kind === "summary" ? (
          <SummaryReport data={data} madeAt={madeAt} />
        ) : (
          <FullReport data={data} madeAt={madeAt} username={username} />
        )}
      </UnitPanelContext.Provider>
    </ForcedTheme.Provider>
  );
}
