import type { Tv, TvToolKey } from "../../api/tv";
import { Area, Card, Delta, HBars, Kpi, Legend, Spark, Swatch, Waiting } from "../charts";
import { BoardHead, activityFrom, boardStyle, fromDay, kpiRow, midRow, overall, periodWord, prevSuffix } from "../parts";
import { C, ROTATION_SCALE, TOOL_COLOR, TOOLS, dayLabel, fmt } from "../theme";

export function dayTicks(days: string[]) {
  const last = days.length - 1;
  return days.map((day, i) => ((i % 7 === 0 && last - i >= 4) || i === last ? dayLabel(day) : ""));
}

export function recordedDaily(tv: Tv, key: TvToolKey) {
  return fromDay(tv.tools[key]?.daily ?? [], activityFrom(tv));
}

export function dailyTotals(tv: Tv) {
  const present = TOOLS.filter((key) => tv.tools[key] !== null).map((key) => recordedDaily(tv, key));
  if (present.length === 0) return [];
  return present[0].map((_, i) => present.reduce((sum, daily) => sum + (daily[i]?.value ?? 0), 0));
}

export function topRows(tv: Tv) {
  return TOOLS.flatMap((key) => (tv.tools[key]?.top ?? []).map((row) => ({ name: row.name, value: row.value, color: TOOL_COLOR[key], id: row.id })))
    .sort((a, b) => b.value - a.value)
    .slice(0, 5);
}

export function UsageBoard({ tv }: { tv: Tv }) {
  const all = overall(tv);
  const jira = tv.tools.jira;
  const ss = tv.tools.smartsheet;
  const present = TOOLS.filter((key) => tv.tools[key] !== null);
  const days = present.length ? recordedDaily(tv, present[0]).map((d) => d.day) : [];
  const waiting = "수집 전";
  return (
    <section style={boardStyle} aria-label="사용량 현황">
      <BoardHead n={2} title="사용량 현황" note="티켓과 행을 얼마나 만들고 고쳤나" />
      <div style={kpiRow(4)}>
        <Kpi
          label="활동 건수"
          value={fmt(all?.items ?? null)}
          delta={all ? <Delta diff={all.prev ? all.items - all.prev.items : null} unit="" goodUp scale={ROTATION_SCALE} suffix={prevSuffix(tv)} /> : waiting}
          spark={<Spark values={dailyTotals(tv)} color={C.ink} />}
        />
        <Kpi
          label={
            <>
              <Swatch color={C.jira} /> Jira 티켓
            </>
          }
          value={fmt(jira?.items ?? null)}
          delta={jira ? <Delta diff={jira.items - jira.prev.items} unit="" goodUp scale={ROTATION_SCALE} suffix={prevSuffix(tv, "jira")} /> : waiting}
          spark={jira ? <Spark values={recordedDaily(tv, "jira").map((d) => d.value)} color={C.jira} /> : undefined}
        />
        <Kpi
          label={
            <>
              <Swatch color={C.ss} /> Smartsheet 행
            </>
          }
          value={fmt(ss?.items ?? null)}
          delta={ss ? <Delta diff={ss.items - ss.prev.items} unit="" goodUp scale={ROTATION_SCALE} suffix={prevSuffix(tv, "smartsheet")} /> : waiting}
          spark={ss ? <Spark values={recordedDaily(tv, "smartsheet").map((d) => d.value)} color={C.ss} /> : undefined}
        />
        <Kpi
          label="1인당 활동"
          value={fmt(all?.per_person ?? null)}
          unit="건"
          delta={all ? <Delta diff={all.prev ? all.per_person - all.prev.per_person : null} unit="건" goodUp scale={ROTATION_SCALE} suffix={prevSuffix(tv)} /> : waiting}
        />
      </div>
      <div style={midRow("1.5fr 1fr")}>
        <Card title="일별 활동" note={periodWord(tv)}>
          {days.length ? (
            <>
              <div style={{ flex: 1, display: "flex", alignItems: "center" }}>
                <Area
                  width={1000}
                  height={360}
                  font={28}
                  labels={dayTicks(days)}
                  series={present.map((key) => ({ values: recordedDaily(tv, key).map((d) => d.value), color: TOOL_COLOR[key] }))}
                />
              </div>
              <Legend
                font={28}
                items={present.map((key) => ({ label: key === "jira" ? "Jira 티켓" : "Smartsheet 행", color: TOOL_COLOR[key] }))}
              />
            </>
          ) : (
            <Waiting font={28}>{present.length ? "-" : "두 도구 모두 수집 전입니다"}</Waiting>
          )}
        </Card>
        <Card title="많이 쓰는 곳 상위 5" note="프로젝트와 시트">
          {topRows(tv).length ? <HBars rows={topRows(tv)} font={30} nameWidth={300} /> : <Waiting font={28}>{periodWord(tv)} 활동이 없습니다</Waiting>}
        </Card>
      </div>
    </section>
  );
}
