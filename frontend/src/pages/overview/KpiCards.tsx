import type { ReactNode } from "react";
import { useDashboard, type Dashboard } from "../../api/dashboard";
import { Card } from "../../components/ui/Card";
import { fmtNum, prevTag, shortestCovered } from "../../format";
import { CompareStrip, PerPersonBars, RatePair, SplitBar, toolRate, TwoSpark, type DeltaSpec } from "./KpiCompare";
import { totalsOf, type Tools, type Totals } from "./overviewMath";

const SPARK_DAYS = 30;

function Delta({ diff, unit, tag }: { diff: number | null; unit: string; tag: string }) {
  if (diff === null) return <span>-</span>;
  if (diff === 0) return <span>직전과 같음</span>;
  return (
    <>
      <span className={diff > 0 ? "font-semibold text-act" : "font-semibold text-idle"}>
        {diff > 0 ? "▲" : "▼"} {fmtNum(Math.abs(diff))}
        {unit}
      </span>{" "}
      {tag}
    </>
  );
}

interface KpiProps {
  label: string;
  value: string;
  unit?: string;
  line: ReactNode;
  side?: ReactNode;
  compare: ReactNode;
}

function Kpi({ label, value, unit, line, side, compare }: KpiProps) {
  return (
    <Card role="region" aria-label={label} className="flex flex-col p-4">
      <h3 className="text-sm text-ink-3">{label}</h3>
      <div className="mt-1 flex items-start gap-2">
        <div className="num flex-1 text-3xl font-bold tracking-tight">
          {value}
          {unit ? <small className="ml-1 text-sm font-medium text-ink-3">{unit}</small> : null}
        </div>
        {side}
      </div>
      <div className="mt-1 text-sm text-ink-3">{line}</div>
      {compare}
    </Card>
  );
}

const SUFFIX_NONE = { jira: "", smartsheet: "" };
const SUFFIX_ITEMS = { jira: " 티켓", smartsheet: " 행" };

export function KpiCards({ data, className }: { data: Dashboard; className: string }) {
  const { tools } = data;
  const prevTools: Tools | null = useDashboard({ from: data.prev.from, to: data.prev.to }).data?.tools ?? null;
  const now = totalsOf(tools);
  const prev = prevTools === null ? null : totalsOf(prevTools);
  const days = data.period.days;
  const tag = `(${prevTag(shortestCovered(data.prev.covered) ?? days)})`;
  const diff = (pick: (totals: Totals) => number) => (prev === null ? null : pick(now) - pick(prev));
  const spec = (pick: DeltaSpec["pick"], unit: string, toned: boolean): DeltaSpec => ({
    prev: prevTools,
    pick,
    unit,
    toned,
    days,
    covered: data.prev.covered,
  });
  return (
    <div className={className}>
      <Kpi
        label="계정 · 두 도구"
        value={fmtNum(now.accounts)}
        line={`사용 ${fmtNum(now.used)} · 미사용 ${fmtNum(now.unused)}`}
        compare={
          <CompareStrip label="계정" tools={tools} delta={spec((tool) => tool.accounts, "", false)}>
            <SplitBar tools={tools} pick={(tool) => tool.accounts} suffix={SUFFIX_NONE} />
          </CompareStrip>
        }
      />
      <Kpi
        label="사용률"
        value={String(now.rate)}
        unit="%"
        line={<Delta diff={diff((t) => t.rate)} unit="%p" tag={tag} />}
        compare={
          <CompareStrip label="사용률" tools={tools} delta={spec(toolRate, "%p", true)}>
            <RatePair tools={tools} />
          </CompareStrip>
        }
      />
      <Kpi
        label="활동 건수"
        value={fmtNum(now.items)}
        line={<Delta diff={diff((t) => t.items)} unit="" tag={tag} />}
        side={<TwoSpark tools={tools} days={SPARK_DAYS} />}
        compare={
          <CompareStrip label="활동 건수" tools={tools} delta={spec((tool) => tool.items, "", true)}>
            <SplitBar tools={tools} pick={(tool) => tool.items} suffix={SUFFIX_ITEMS} />
          </CompareStrip>
        }
      />
      <Kpi
        label="1인당 활동"
        value={fmtNum(now.perPerson)}
        unit="건"
        line={<Delta diff={diff((t) => t.perPerson)} unit="건" tag={tag} />}
        compare={
          <CompareStrip label="1인당 활동" tools={tools} delta={spec((tool) => tool.per_person, "건", true)}>
            <PerPersonBars tools={tools} />
          </CompareStrip>
        }
      />
    </div>
  );
}
