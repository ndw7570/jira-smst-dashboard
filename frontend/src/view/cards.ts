import type { R, Status, Tool } from "../api/types";
import { fmt, pct } from "./format";

export type StatusCounts = Record<Status, number>;

export type CardStats = {
  total: number;
  counts: StatusCounts;
  rate7: number;
  rate30: number;
  nonePct: number;
  bar: StatusCounts;
  volume: { label: string; value: number; hint: string };
  notes: string[];
};

function card(states: Status[], volume: CardStats["volume"], notes: string[]): CardStats {
  const n = states.length;
  const c: StatusCounts = { act: 0, low: 0, none: 0 };
  states.forEach((st) => {
    if (!(st in c)) throw new Error(`알 수 없는 상태 값: ${String(st)}`);
    c[st] += 1;
  });
  return {
    total: n,
    counts: c,
    rate7: pct(c.act, n),
    rate30: pct(c.act + c.low, n),
    nonePct: pct(c.none, n),
    bar: { act: pct(c.act, n), low: pct(c.low, n), none: pct(c.none, n) },
    volume,
    notes: notes.filter(Boolean),
  };
}

export function cardStats(r: R, tool: Tool): CardStats | null {
  if (tool === "jira") {
    const J = r.J;
    if (!J) return null;
    const j30 = J.issues.filter((x) => x.u != null && x.u >= r.T30);
    return card(
      r.persons.flatMap((p) => (p.j ? [p.j.st] : [])),
      { label: "30일 갱신 작업", value: j30.length, hint: `스페이스 ${fmt(new Set(j30.map((x) => x.p)).size)}개` },
      [
        J.outsiders ? `배정 가능 목록 외 작업 참여자 ${fmt(J.outsiders)}명 포함` : "",
        J.assignFail ? `스페이스 ${fmt(J.assignFail)}개의 배정 가능 인원 조회 실패(대상 인원 일부 누락 가능)` : "",
        J.partial ? "일부 기간 작업 조회 실패(응답 지연) · 활동 수치가 실제보다 적을 수 있음" : "",
      ],
    );
  }
  const S = r.S;
  if (!S) return null;
  const s30 = S.rows.filter((row) => row.m && row.m >= r.T30);
  return card(
    r.persons.flatMap((p) => (p.s ? [p.s.st] : [])),
    { label: "30일 수정 행", value: s30.length, hint: `시트 ${fmt(new Set(s30.map((row) => row.sh)).size)}개` },
    [
      S.partial ? "일부 수정 행 조회 실패(응답 지연) · 활동 수치가 실제보다 적을 수 있음" : "",
      S.asgError && S.asgDone ? `담당 작업 조회 실패 · 그래프 말풍선은 수정자 기준 표시 (${S.asgError})` : "",
    ],
  );
}
