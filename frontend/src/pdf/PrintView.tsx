import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { referenceTime, type DashboardData } from "../api/dashboard";
import { ActivitySections } from "../components/ActivitySections";
import { ForcedTheme, PrintMode } from "../components/charts/chartTheme";
import { Criteria } from "../components/Criteria";
import { ErrorBox } from "../components/ErrorBox";
import { Legend } from "../components/Legend";
import { PeopleTable } from "../components/PeopleTable";
import { ToolCard } from "../components/ToolCard";
import { pdfNote, type PeopleViewState } from "../peopleView";
import { cardStats } from "../view/cards";
import { dk, formatStamp } from "../view/format";
import { peopleRows } from "../view/people";
import type { PdfScope } from "./exportPdf";
import styles from "./PrintView.module.css";

interface PrintViewProps {
  data: DashboardData;
  scope: PdfScope;
  people: PeopleViewState;
  onReady: (element: HTMLElement) => void;
}

function Section({ no, title, hint }: { no: number; title: string; hint?: string }) {
  return (
    <h3 className={styles.sec}>
      <span className={styles.no}>{no}</span>
      {title}
      {hint ? <small>{hint}</small> : null}
    </h3>
  );
}

function People({ data, people }: { data: DashboardData; people: PeopleViewState }) {
  if (data.J.error && data.S.error) return <ErrorBox reason="두 도구 모두 조회 실패" />;
  const rows = peopleRows(data.R, people);
  return (
    <>
      <p className={styles.note}>{pdfNote(people)}</p>
      <PeopleTable
        rows={rows}
        sort={people.sort}
        layout="desktop"
        expanded={new Set(rows.map((row) => row.key))}
        onSort={() => {}}
        onToggle={() => {}}
      />
    </>
  );
}

export function PrintView({ data, scope, people, onReady }: PrintViewProps) {
  const ref = useRef<HTMLDivElement>(null);
  const { R } = data;
  const at = referenceTime(data);

  useEffect(() => {
    if (!ref.current) throw new Error("PrintView root is missing");
    ref.current.setAttribute("inert", "");
    onReady(ref.current);
  }, [onReady]);

  return createPortal(
    <ForcedTheme.Provider value="light">
      <PrintMode.Provider value>
        <div ref={ref} className={styles.print} data-theme="light" data-print-view={scope} aria-hidden="true">
          <header className={styles.header}>
            <div>
              <div className={styles.brand}>INTERX</div>
              <h1>Jira · Smartsheet 사용률 현황</h1>
            </div>
            <div className={styles.meta}>
              <div>기준 시각 {at === null ? "-" : formatStamp(at)}</div>
              <div>
                조회 기간 {dk(R.T30)} ~ {dk(R.now)} (최근 30일) · 활성 판단 {dk(R.T7)} ~ {dk(R.now)} (최근 7일)
              </div>
              <Legend />
            </div>
          </header>
          <Section no={1} title="도구별 사용률" hint="대상 인원 대비 · 활동 기준" />
          <div className={styles.pair}>
            <ToolCard
              tool="jira"
              title="Jira"
              subtitle={data.site.jira}
              stats={cardStats(R, "jira")}
              error={data.J.error}
              loaded
            />
            <ToolCard
              tool="smartsheet"
              title="Smartsheet"
              subtitle={data.site.smartsheet}
              stats={cardStats(R, "smartsheet")}
              error={data.S.error}
              loaded
            />
          </div>
          {scope === "all" ? (
            <>
              <Section no={2} title="사람별 현황" hint="미사용 · 주의 우선" />
              <People data={data} people={people} />
            </>
          ) : null}
          <Section no={3} title="활용 현황" />
          <ActivitySections data={data} />
          <div className={styles.criteria}>
            <Criteria />
          </div>
        </div>
      </PrintMode.Provider>
    </ForcedTheme.Provider>,
    document.body,
  );
}
