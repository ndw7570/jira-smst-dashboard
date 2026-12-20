import type { ReactNode } from "react";
import type { Dashboard } from "../../api/dashboard";
import { CHART_COLORS } from "../../charts/echarts";
import { Card } from "../../components/ui/Card";
import { fmtNum } from "../../format";
import { cx, focusRing } from "../../lib/cx";
import { addDays } from "../../period/period";
import { useTheme } from "../../theme";
import { usePeopleLink } from "./CrossCard";
import { Legend } from "./Legend";
import { concentration, historyStart, IDLE_LABELS, idleSpans, WEEKDAY_LABELS, weekdaySums } from "./overviewMath";

const MIN_RHYTHM_DAYS = 7;
const IDLE_TONES = ["bg-yellow-200", "bg-amber-400", "bg-orange-500", "bg-red-500", "bg-gray-400"];
const note = "mt-2 text-xs text-gray-500 dark:text-gray-400";

function CardHead({ title, side }: { title: string; side: ReactNode }) {
  return (
    <div className="mb-2 flex flex-wrap items-center gap-2">
      <h3 className="font-semibold">{title}</h3>
      <span className="ml-auto text-xs text-gray-500 dark:text-gray-400">{side}</span>
    </div>
  );
}

export function ConcentrationCard({ data }: { data: Dashboard }) {
  const colors = CHART_COLORS[useTheme()];
  const { values, total, top80 } = concentration(data.persons);
  const W = 520;
  const H = 170;
  const left = 34;
  const right = 10;
  const base = H - 12;
  const plot = base - 14;
  const step = (W - left - right) / Math.max(values.length, 1);
  const yOf = (ratio: number) => base - plot * ratio;
  let running = 0;
  const points = values
    .map((value, index) => {
      running += value;
      return `${left + step * (index + 1)},${yOf(running / total)}`;
    })
    .join(" ");
  const x80 = left + step * top80;
  return (
    <Card role="region" aria-label="활동 집중도" className="p-4">
      <CardHead title="활동 집중도" side="사람별 활동 건수 누적" />
      {total === 0 ? (
        <p className="py-10 text-center text-sm text-gray-400">해당 데이터 없음</p>
      ) : (
        <>
          <svg role="img" aria-label={`상위 ${top80}명이 활동의 80%`} viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full">
            {[0.5, 0.8, 1].map((ratio) => (
              <g key={ratio}>
                <line x1={left} x2={W - right} y1={yOf(ratio)} y2={yOf(ratio)} stroke={colors.grid} />
                <text x={left - 6} y={yOf(ratio) + 4} textAnchor="end" fontSize={11} fill={colors.muted}>
                  {ratio * 100}%
                </text>
              </g>
            ))}
            {values.map((value, index) => {
              const height = (plot * value) / values[0] / 2;
              return (
                <rect
                  key={index}
                  x={left + step * index}
                  y={base - height}
                  width={Math.max(step - 1, 0.5)}
                  height={height}
                  fill={colors.jira1}
                />
              );
            })}
            <polyline points={`${left},${base} ${points}`} fill="none" stroke={colors.jira3} strokeWidth={2.5} />
            <line x1={x80} x2={x80} y1={base} y2={yOf(1)} stroke={colors.jira3} strokeDasharray="4 4" />
            <text
              x={x80 + 6 > W - 170 ? x80 - 6 : x80 + 6}
              y={yOf(0.35)}
              textAnchor={x80 + 6 > W - 170 ? "end" : "start"}
              fontSize={12}
              fontWeight={600}
              fill={colors.text}
            >
              상위 {top80}명이 활동의 80%
            </text>
          </svg>
          <div className="flex justify-between text-xs text-gray-500 dark:text-gray-400">
            <span>활동 많은 사람 →</span>
            <span>사용 {fmtNum(values.length)}명</span>
          </div>
        </>
      )}
      <p className={note}>곡선이 가파를수록 소수에게 몰려 있음</p>
    </Card>
  );
}

function Columns({ children }: { children: ReactNode }) {
  return <div className="relative flex h-40 items-end gap-2.5 pb-6">{children}</div>;
}

function ColumnLabel({ text }: { text: string }) {
  return <span className="absolute -bottom-5 text-xs whitespace-nowrap text-gray-500 dark:text-gray-400">{text}</span>;
}

export function IdleSpanCard({ data }: { data: Dashboard }) {
  const toPeople = usePeopleLink();
  const start = historyStart(data.tools);
  const counts = idleSpans(data.persons, data.today, start);
  const total = counts.reduce((sum, count) => sum + count, 0);
  const max = Math.max(1, ...counts);
  const trueFrom = start === null ? null : addDays(start, 90);
  return (
    <Card role="region" aria-label="미사용 기간 분포" className="p-4">
      <CardHead title="미사용 기간 분포" side={`미사용 ${fmtNum(total)}명`} />
      <Columns>
        {counts.map((count, index) => (
          <button
            key={IDLE_LABELS[index]}
            type="button"
            aria-label={`${IDLE_LABELS[index]} ${count}명`}
            onClick={() => toPeople({ f: "idle" })}
            className={cx("relative flex h-full flex-1 cursor-pointer flex-col items-center justify-end", focusRing)}
          >
            <b className="num mb-0.5 text-xs font-semibold">{fmtNum(count)}</b>
            <i
              aria-hidden="true"
              className={cx("block min-h-[3px] w-[70%] rounded-t", IDLE_TONES[index])}
              style={{ height: `${(count / max) * 100}%` }}
            />
            <ColumnLabel text={IDLE_LABELS[index]} />
          </button>
        ))}
      </Columns>
      <p className={note}>
        기록 전 = 활동 기록 시작({start ?? "-"}) 전부터 안 씀
        {trueFrom !== null && trueFrom > data.today ? ` · ${trueFrom} 부터 90일 구간이 참` : ""}
      </p>
    </Card>
  );
}

export function WeekdayCard({ data }: { data: Dashboard }) {
  const jira = weekdaySums(data.tools.jira?.daily);
  const smartsheet = weekdaySums(data.tools.smartsheet?.daily);
  const max = Math.max(1, ...jira, ...smartsheet);
  const height = (value: number) => ({ height: `${(value / max) * 100}%` });
  return (
    <Card role="region" aria-label="요일 리듬" className="p-4">
      <CardHead
        title="요일 리듬"
        side={
          <Legend
            items={[
              { label: "Jira", swatch: "bg-jira" },
              { label: "Smartsheet", swatch: "bg-ss" },
            ]}
          />
        }
      />
      {data.period.days < MIN_RHYTHM_DAYS ? (
        <p className="py-10 text-center text-sm text-gray-400">7일 이상 기간에서 보입니다</p>
      ) : (
        <Columns>
          {WEEKDAY_LABELS.map((label, index) => (
            <div
              key={label}
              role="img"
              aria-label={`${label} Jira ${jira[index]} · Smartsheet ${smartsheet[index]}`}
              className="relative flex h-full flex-1 flex-col items-center justify-end"
            >
              <div className="flex h-full w-4/5 items-end gap-[3px]">
                <i className="block min-h-px flex-1 rounded-t bg-jira" style={height(jira[index])} />
                <i className="block min-h-px flex-1 rounded-t bg-ss" style={height(smartsheet[index])} />
              </div>
              <ColumnLabel text={label} />
            </div>
          ))}
        </Columns>
      )}
      <p className={note}>조회 기간 일별 활동을 요일로 묶음</p>
    </Card>
  );
}
