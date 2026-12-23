import { http } from "msw";
import type { KindCounts, ReasonCounts, Tv, TvEventRow, TvMoney, TvSeats, TvTool } from "../../api/tv";
import { ok, server } from "../server";

const TODAY = "2026-12-17";
const MONTHS = ["2026-07", "2026-08", "2026-09", "2026-10", "2026-11", "2026-12"];

function shiftDay(day: string, days: number) {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

const DAYS = Array.from({ length: 30 }, (_, i) => shiftDay(TODAY, i - 29));

function tool(prefix: "j" | "s", base: number, units: TvTool["units"]): TvTool {
  return {
    accounts: base + 4,
    used: base,
    unused: 4,
    items: base * 10,
    per_person: 10,
    used_rate: Math.round((base * 100) / (base + 4)),
    accounts_note: null,
    prev: { accounts: base + 5, used: base - 1, unused: 6, items: base * 9, per_person: 9, used_rate: 60 },
    daily: DAYS.map((day, i) => ({ day, value: (i * 3 + base) % 7 })),
    top: [
      { id: `${prefix}:1`, name: `합성 단위 ${prefix}1`, value: base * 4 },
      { id: `${prefix}:2`, name: `합성 단위 ${prefix}2`, value: base * 2 },
    ],
    seat_months: MONTHS.map((month, i) => ({ month, value: i === 0 ? null : base + 10 - i })),
    unused_months: MONTHS.map((month) => ({ month, value: 3 })),
    reclaimed_months: MONTHS.map((month, i) => ({ month, value: i % 3 })),
    reclaim: { target: 5, reclaimed: 2, new: 1, remaining: 3, note: null, rate: 40 },
    units,
  };
}

const kinds = (added: number, changed: number, removed: number): KindCounts => ({ added, changed, removed });

export const noReasons: ReasonCounts = {
  inactive: 0,
  reactivated: 0,
  unassigned: 0,
  declined: 0,
  seat_changed: 0,
  permission: 0,
  other: 0,
};

const line = (row: Pick<TvEventRow, "day" | "tool" | "kind" | "name" | "reason">): TvEventRow => ({
  ...row,
  prev_day: row.day,
  detail: null,
  source: "snapshot",
  changed_at: null,
  actor: null,
});

export const syntheticMoney: TvMoney = {
  seat_cost: 900_000,
  leaking: 120_000,
  saved: 60_000,
  not_bought: 30_000,
  saved_total: 150_000,
  annual: 1_800_000,
  waterfall_end: 870_000,
  months: MONTHS.map((month, i) => ({ month, value: 1_000_000 - i * 20_000 })),
};

export function buildTv(overrides: Partial<Tv> = {}): Tv {
  return {
    today: TODAY,
    period: { from: DAYS[0], to: TODAY, days: 30 },
    prev: { from: shiftDay(DAYS[0], -30), to: shiftDay(DAYS[0], -1), covered: { jira: 30, smartsheet: 30 } },
    tools: { jira: tool("j", 8, { total: 5, active: 3 }), smartsheet: tool("s", 6, { total: 6, active: 2 }) },
    total: {
      accounts: 22,
      used: 14,
      unused: 8,
      items: 140,
      per_person: 10,
      used_rate: 64,
      prev: { accounts: 24, used: 12, unused: 12, items: 126, per_person: 9, used_rate: 50 },
    },
    events: {
      totals: kinds(1, 1, 1),
      changed_by_reason: { ...noReasons, seat_changed: 1 },
      by_tool: { jira: kinds(1, 0, 0), smartsheet: kinds(0, 1, 1) },
      prev: { ...kinds(0, 0, 2), changed_by_reason: noReasons },
      daily: DAYS.map((day, i) => ({ day, ...kinds(i === 3 ? 1 : 0, i === 10 ? 1 : 0, i === 20 ? 1 : 0) })),
      recent: [
        line({ day: DAYS[20], tool: "smartsheet", kind: "removed", name: "가○수", reason: "deleted" }),
        line({ day: DAYS[10], tool: "smartsheet", kind: "changed", name: "BO***b", reason: "seat_changed" }),
        line({ day: DAYS[3], tool: "jira", kind: "added", name: "나○희", reason: null }),
      ],
    },
    persons: {
      used: 10,
      unused: 5,
      review: 2,
      used_rate: 67,
      idle_bins: { "1-30": 1, "31-60": 1, "61-90": 1, "90+": 2, none: 0 },
      rows: [
        { name: "다○수", j: { used: false, last: DAYS[0], count: 0, units: [] }, s: null },
        { name: "CH***s", j: { used: true, last: TODAY, count: 7, units: [["합성 단위 j1", 7]] }, s: { used: false, last: null, count: 0, units: [] } },
      ],
    },
    people: {
      total: 15,
      active_within: { "7": 6, "30": 10, "60": 11, "90": 12 },
      over_90: 2,
      none: 1,
      prev_unused: 7,
      longest_idle: [
        { name: "가○나", tools: ["jira", "smartsheet"], last: null, days: null },
        { name: "AB***c", tools: ["jira"], last: "2026-05-01", days: 230 },
        { name: "다○라", tools: ["smartsheet"], last: "2026-08-20", days: 119 },
        { name: "DE***f", tools: ["jira"], last: "2026-10-01", days: 77 },
        { name: "마○바", tools: ["jira"], last: "2026-11-10", days: 37 },
      ],
    },
    reclaim_total: { target: 10, reclaimed: 4, new: 2, remaining: 6, rate: 40 },
    reclaimed_list: [{ day: DAYS[25], tool: "jira", name: "라○희", kind: "changed", reason: "inactive" }],
    seats: {
      jira: { seats: 12, unused: 4, freed: 2, reused: 1, freed_total: 5, bought: null, remaining: null },
      smartsheet: { seats: 10, unused: 4, freed: 2, reused: 0, freed_total: 3, bought: null, remaining: null },
      total: { seats: 22, unused: 8, freed: 4, reused: 1, freed_total: 8 },
    },
    money: null,
    J: { at: Date.UTC(2026, 11, 17, 0, 20), error: null, stale: null },
    S: { at: Date.UTC(2026, 11, 17, 0, 20), error: null, stale: null },
    since: {
      months: { from: "2026-06-01", since: "2026-07-01" },
      events: { from: "2026-06-01", since: "2026-06-02" },
      reclaim: null,
      review: { from: "2026-05-01", since: "2026-07-30" },
    },
    login: { last: { at: Date.UTC(2026, 11, 17, 4, 5), name: "김○수", role: "admin" }, fail_today: 2, ok_today: 3 },
    ...overrides,
  };
}

export function serveTv(build: () => Tv = () => buildTv()) {
  const requests: Request[] = [];
  server.use(
    http.get("*/api/usage/tv/", ({ request }) => {
      requests.push(request);
      return ok(build());
    }),
  );
  return requests;
}

export function shortHistoryTv(): Tv {
  const base = buildTv();
  const pending = { target: null, reclaimed: null, new: null, remaining: 3, note: "이 길이(30일)는 시작일 2027-01-15 부터 표시", rate: null };
  const young = (source: TvTool): TvTool => ({
    ...source,
    seat_months: source.seat_months.map((m, i) => ({ month: m.month, value: i === 5 ? source.accounts : null })),
    unused_months: source.unused_months.map((m, i) => ({ month: m.month, value: i === 5 ? source.unused : null })),
    reclaimed_months: source.reclaimed_months.map((m) => ({ month: m.month, value: 0 })),
    reclaim: pending,
  });
  const seats = <T extends TvSeats>(s: T): T => ({ ...s, freed: null, reused: null, freed_total: 0 });
  return {
    ...base,
    tools: { jira: young(base.tools.jira!), smartsheet: young(base.tools.smartsheet!) },
    events: {
      totals: kinds(0, 0, 0),
      changed_by_reason: noReasons,
      by_tool: { jira: kinds(0, 0, 0), smartsheet: kinds(0, 0, 0) },
      prev: { ...kinds(0, 0, 0), changed_by_reason: noReasons },
      daily: base.events.daily.map((d) => ({ day: d.day, ...kinds(0, 0, 0) })),
      recent: [],
    },
    persons: { ...base.persons, review: 0, idle_bins: { "1-30": 0, "31-60": 0, "61-90": 0, "90+": 0, none: 5 } },
    reclaim_total: { target: null, reclaimed: null, new: null, remaining: 6, rate: null },
    reclaimed_list: [],
    seats: { jira: seats(base.seats.jira!), smartsheet: seats(base.seats.smartsheet!), total: seats(base.seats.total!) },
    since: {
      months: { from: "2026-12-16", since: "2027-01-01" },
      events: { from: "2026-12-16", since: "2026-12-17" },
      reclaim: { from: "2026-12-16", since: "2027-01-15" },
      review: { from: "2026-12-16", since: "2027-03-16" },
    },
  };
}
