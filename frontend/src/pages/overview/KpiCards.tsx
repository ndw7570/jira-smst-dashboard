import type { ReactNode } from "react";
import { useDashboard, type Dashboard } from "../../api/dashboard";
import { CHART_COLORS } from "../../charts/echarts";
import { Card } from "../../components/ui/Card";
import { fmtNum } from "../../format";
import { useTheme } from "../../theme";
import { combinedDaily, totalsOf, type Totals } from "./overviewMath";

const SPARK_DAYS = 30;

function Delta({ diff, unit, days }: { diff: number | null; unit: string; days: number }) {
  if (diff === null) return <span>-</span>;
  if (diff === 0) return <span>직전과 같음</span>;
  return (
    <>
      <span className={diff > 0 ? "font-semibold text-act" : "font-semibold text-idle"}>
        {diff > 0 ? "▲" : "▼"} {fmtNum(Math.abs(diff))}
        {unit}
      </span>{" "}
      직전 {days}일
    </>
  );
}

function Spark({ values }: { values: number[] }) {
  const colors = CHART_COLORS[useTheme()];
  if (values.length < 2) return null;
  const width = 120;
  const height = 36;
  const max = Math.max(...values);
  const min = Math.min(...values);
  const points = values
    .map((value, index) => `${(index / (values.length - 1)) * width},${height - 3 - ((value - min) / (max - min || 1)) * (height - 8)}`)
    .join(" ");
  return (
    <svg aria-hidden="true" width={width} height={height} className="absolute right-4 bottom-3">
      <polyline points={points} fill="none" stroke={colors.muted} strokeWidth={2} />
    </svg>
  );
}

interface KpiProps {
  label: string;
  value: string;
  unit?: string;
  line: ReactNode;
  extra?: ReactNode;
}

function Kpi({ label, value, unit, line, extra }: KpiProps) {
  return (
    <Card role="region" aria-label={label} className="p-4">
      <h3 className="text-sm text-gray-500 dark:text-gray-400">{label}</h3>
      <div className="num mt-1 text-3xl font-bold tracking-tight">
        {value}
        {unit ? <small className="ml-1 text-sm font-medium text-gray-500 dark:text-gray-400">{unit}</small> : null}
      </div>
      <div className="mt-1 text-sm text-gray-500 dark:text-gray-400">{line}</div>
      {extra}
    </Card>
  );
}

function usePrevTotals(data: Dashboard): Totals | null {
  const prev = useDashboard({ from: data.prev.from, to: data.prev.to });
  return prev.data ? totalsOf(prev.data.tools) : null;
}

export function KpiCards({ data, className }: { data: Dashboard; className: string }) {
  const now = totalsOf(data.tools);
  const prev = usePrevTotals(data);
  const days = data.period.days;
  const diff = (pick: (totals: Totals) => number) => (prev === null ? null : pick(now) - pick(prev));
  const spark = combinedDaily(data.tools)
    .slice(-SPARK_DAYS)
    .map((item) => item.value);
  return (
    <div className={className}>
      <Kpi
        label="계정 · 두 도구"
        value={fmtNum(now.accounts)}
        line={`사용 ${fmtNum(now.used)} · 미사용 ${fmtNum(now.unused)}`}
      />
      <Kpi label="사용률" value={String(now.rate)} unit="%" line={<Delta diff={diff((t) => t.rate)} unit="%p" days={days} />} />
      <Kpi
        label="활동 건수"
        value={fmtNum(now.items)}
        line={<Delta diff={diff((t) => t.items)} unit="" days={days} />}
        extra={<Spark values={spark} />}
      />
      <Kpi
        label="1인당 활동"
        value={fmtNum(now.perPerson)}
        unit="건"
        line={<Delta diff={diff((t) => t.perPerson)} unit="건" days={days} />}
      />
    </div>
  );
}
