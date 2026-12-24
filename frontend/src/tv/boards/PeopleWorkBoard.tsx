import type { CSSProperties } from "react";
import type { Tv, TvPeopleWork, TvPeopleWorkPerson, TvPeopleWorkUnit } from "../../api/tv";
import { Card, Legend, Waiting } from "../charts";
import { BoardHead, ToolDot, boardStyle, midRow } from "../parts";
import { C, ROTATION_SCALE, fmt } from "../theme";

export const PEOPLE_BOARD_TITLE = "이용자별 프로젝트 현황";

const STAGE_COLOR = { done: C.jira3, doing: C.jira1 };

const RANK_COLUMNS = "40px 130px 1fr 100px";
const COLUMNS = "500px 1fr 500px";
const rankGrid: CSSProperties = { display: "grid", gridTemplateColumns: RANK_COLUMNS, gap: 16, padding: "0 14px", alignItems: "center" };
const right: CSSProperties = { textAlign: "right", fontVariantNumeric: "tabular-nums" };

function percent(rate: number | null) {
  return rate === null ? "-" : `${rate}%`;
}

function Ranking({
  title,
  people,
  current,
  onPick,
  rowMark,
  empty,
}: {
  title: string;
  people: TvPeopleWorkPerson[];
  current: number | null;
  onPick: (index: number) => void;
  rowMark: "data-pw-row" | "data-pw-least-row";
  empty: string;
}) {
  const max = Math.max(0, ...people.map((person) => person.activity));
  return (
    <Card title={title}>
      <div style={{ ...rankGrid, fontSize: 28, color: C.ink3, marginBottom: 6 }}>
        <span />
        <span>이름</span>
        <span>활동</span>
        <span style={right}>건</span>
      </div>
      {people.length === 0 ? <div style={{ fontSize: 28, color: C.ink3, padding: "12px 14px" }}>{empty}</div> : null}
      {people.map((person, i) => {
        const on = i === current;
        return (
          <button
            type="button"
            key={`${person.name}-${i}`}
            {...{ [rowMark]: "" }}
            aria-label={`${person.name} 보기`}
            aria-current={on ? "true" : undefined}
            onClick={() => onPick(i)}
            style={{
              all: "unset",
              ...rankGrid,
              boxSizing: "border-box",
              cursor: "pointer",
              height: 58,
              borderRadius: 12,
              fontSize: ROTATION_SCALE.body,
              background: on ? C.surface2 : undefined,
            }}
          >
            <span style={{ color: C.ink3, fontVariantNumeric: "tabular-nums" }}>{i + 1}</span>
            <span style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{person.name}</span>
            <div style={{ height: 22, background: on ? C.lineStrong : C.track, borderRadius: 6, overflow: "hidden" }}>
              <i data-pw-bar style={{ display: "block", height: "100%", width: `${max === 0 ? 0 : (person.activity / max) * 100}%`, background: C.act, borderRadius: 6 }} />
            </div>
            <span style={{ ...right, fontWeight: 700 }}>{fmt(person.activity)}</span>
          </button>
        );
      })}
    </Card>
  );
}

const NUMBER_FONT = 54;
const LONG_NUMBER = 1_000;
const LONG_NUMBER_FONT = 44;

function PersonNumber({ label, value, unit, bad }: { label: string; value: number | null; unit: string; bad?: boolean }) {
  const font = value !== null && value >= LONG_NUMBER ? LONG_NUMBER_FONT : NUMBER_FONT;
  return (
    <div style={{ background: C.page, borderRadius: 14, padding: "10px 18px", minWidth: 0, overflow: "hidden", display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 12 }}>
      <div style={{ fontSize: 28, color: C.ink3, whiteSpace: "nowrap" }}>{label}</div>
      <div
        data-testid={`pw-kpi-${label}`}
        style={{ fontSize: font, fontWeight: 700, lineHeight: 1.2, whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums", color: bad ? C.bad : C.ink }}
      >
        {value === null ? "-" : fmt(value)}
        {value === null ? null : <small style={{ fontSize: 28, fontWeight: 600, color: C.ink2, marginLeft: 4 }}>{unit}</small>}
      </div>
    </div>
  );
}

type Stages = { todo: number; doing: number; done: number };

function jiraStages(unit: TvPeopleWorkUnit): Stages {
  const { todo, doing, done } = unit;
  if (todo === null || doing === null || done === null) throw new Error(`Jira 단위 ${unit.name} 의 단계 수가 비어 있습니다`);
  return { todo, doing, done };
}

function StageBar({ stages }: { stages: Stages }) {
  const total = stages.todo + stages.doing + stages.done;
  const pieces = (["done", "doing"] as const).filter((stage) => stages[stage] > 0);
  return (
    <div style={{ display: "flex", height: 26, gap: 3, borderRadius: 7, overflow: "hidden", background: C.track }}>
      {total === 0
        ? null
        : pieces.map((stage) => (
            <span key={stage} data-pw-stage={stage} style={{ display: "block", height: "100%", width: `${(stages[stage] / total) * 100}%`, background: STAGE_COLOR[stage] }} />
          ))}
    </div>
  );
}

function UnitRow({ unit }: { unit: TvPeopleWorkUnit }) {
  return (
    <div data-pw-unit style={{ display: "grid", gridTemplateColumns: "24px minmax(0, 1fr) 220px 90px", alignItems: "center", gap: 16, height: 48, fontSize: ROTATION_SCALE.body }}>
      <ToolDot tool={unit.tool} size={20} />
      <span style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{unit.name}</span>
      {unit.tool === "jira" ? (
        <>
          <StageBar stages={jiraStages(unit)} />
          <span style={{ ...right, fontWeight: 700 }}>{percent(unit.rate)}</span>
        </>
      ) : (
        <span data-testid="pw-unit-activity" style={{ ...right, gridColumn: "3 / 5", fontSize: ROTATION_SCALE.body, fontWeight: 700, whiteSpace: "nowrap" }}>
          활동 {fmt(unit.activity)}건
        </span>
      )}
    </div>
  );
}

function Focus({ person, days }: { person: TvPeopleWorkPerson; days: number }) {
  return (
    <Card>
      <div style={{ display: "flex", flexDirection: "column", gap: 4, marginBottom: 14, minWidth: 0 }}>
        <b data-testid="pw-focus-name" style={{ fontSize: 54, lineHeight: 1.15, whiteSpace: "nowrap" }}>
          {person.name}
        </b>
        <span data-testid="pw-focus-line" style={{ fontSize: 28, color: C.ink3, whiteSpace: "nowrap" }}>
          활동 티켓 {fmt(person.activity_jira)}건, 행 {fmt(person.activity_smartsheet)}건, 활동한 날 {fmt(person.active_days)} / {fmt(days)}일
        </span>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 12, marginBottom: 16 }}>
        <PersonNumber label="프로젝트" value={person.unit_count} unit="개" />
        <PersonNumber label="Jira 맡은 티켓" value={person.task_total} unit="건" />
        <PersonNumber label="Jira 완료율" value={person.rate} unit="%" />
        <PersonNumber label="Jira 기한 지남" value={person.overdue} unit="건" bad={(person.overdue ?? 0) >= 1} />
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
        {person.units.map((unit, i) => (
          <UnitRow key={`${unit.tool}-${unit.name}-${i}`} unit={unit} />
        ))}
      </div>
      {person.units_more > 0 ? <div style={{ fontSize: 28, color: C.ink3, marginTop: 8 }}>그 밖 {fmt(person.units_more)}개</div> : null}
      <div data-testid="pw-legend" style={{ marginTop: "auto", paddingTop: 12 }}>
        <Legend
          font={28}
          items={[
            { label: "Jira", color: C.jira },
            { label: "Smartsheet", color: C.ss },
          ]}
        >
          <span>Jira 막대: 밝은 칸 완료, 어두운 칸 진행 중, 빈 칸 할 일</span>
        </Legend>
      </div>
    </Card>
  );
}

function Body({
  work,
  person,
  least,
  onPick,
  onPickLeast,
}: {
  work: TvPeopleWork;
  person: number;
  least: number | null;
  onPick: (index: number) => void;
  onPickLeast: (index: number) => void;
}) {
  if (work.people.length === 0) return <Waiting font={ROTATION_SCALE.title}>최근 {fmt(work.days)}일에 활동한 사람이 없습니다</Waiting>;
  const current = person % work.people.length;
  const shown = least === null ? work.people[current] : work.least_people[least];
  return (
    <div data-pw-columns style={midRow(COLUMNS)}>
      <Ranking title="활동 많은 순" people={work.people} current={least === null ? current : null} onPick={onPick} rowMark="data-pw-row" empty="" />
      <Focus person={shown} days={work.days} />
      <Ranking title="활동 적은 순" people={work.least_people} current={least} onPick={onPickLeast} rowMark="data-pw-least-row" empty="더 보일 사람이 없습니다" />
    </div>
  );
}

export function PeopleWorkBoard({
  tv,
  n,
  person,
  least,
  onPick,
  onPickLeast,
}: {
  tv: Tv;
  n: number;
  person: number;
  least: number | null;
  onPick: (index: number) => void;
  onPickLeast: (index: number) => void;
}) {
  const work = tv.people_work;
  if (!work) throw new Error(`people_work 가 없는데 보드 ${n} 에 이용자별 프로젝트 현황을 그리려 했습니다`);
  return (
    <section style={boardStyle} aria-label={PEOPLE_BOARD_TITLE}>
      <BoardHead n={n} title={PEOPLE_BOARD_TITLE} />
      <Body work={work} person={person} least={least} onPick={onPick} onPickLeast={onPickLeast} />
    </section>
  );
}
