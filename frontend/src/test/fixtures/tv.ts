import { http } from "msw";
import type { KindCounts, Tv, TvMoney, TvTool } from "../../api/tv";
import { ok, server } from "../server";

const TODAY = "2026-12-17";
const MONTHS = ["2026-07", "2026-08", "2026-09", "2026-10", "2026-11", "2026-12"];

function shiftDay(day: string, days: number) {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

const DAYS = Array.from({ length: 30 }, (_, i) => shiftDay(TODAY, i - 29));

function tool(prefix: "j" | "s", base: number): TvTool {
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
  };
}

const kinds = (added: number, changed: number, removed: number): KindCounts => ({ added, changed, removed });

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
    prev: { from: shiftDay(DAYS[0], -30), to: shiftDay(DAYS[0], -1) },
    tools: { jira: tool("j", 8), smartsheet: tool("s", 6) },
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
      by_tool: { jira: kinds(1, 0, 0), smartsheet: kinds(0, 1, 1) },
      prev: kinds(0, 0, 2),
      daily: DAYS.map((day, i) => ({ day, ...kinds(i === 3 ? 1 : 0, i === 10 ? 1 : 0, i === 20 ? 1 : 0) })),
      recent: [
        { day: DAYS[20], tool: "smartsheet", kind: "removed", name: "가○○", reason: "seat_changed" },
        { day: DAYS[10], tool: "smartsheet", kind: "changed", name: "B***", reason: null },
        { day: DAYS[3], tool: "jira", kind: "added", name: "나○○", reason: null },
      ],
    },
    persons: {
      used: 10,
      unused: 5,
      review: 2,
      used_rate: 67,
      idle_bins: { "1-30": 1, "31-60": 1, "61-90": 1, "90+": 2, none: 0 },
      rows: [
        { name: "다○○", j: { used: false, last: DAYS[0], count: 0, units: [] }, s: null },
        { name: "C***", j: { used: true, last: TODAY, count: 7, units: [["합성 단위 j1", 7]] }, s: { used: false, last: null, count: 0, units: [] } },
      ],
    },
    reclaim_total: { target: 10, reclaimed: 4, new: 2, remaining: 6, rate: 40 },
    reclaimed_list: [{ day: DAYS[25], tool: "jira", name: "라○○", reason: "inactive" }],
    seats: {
      jira: { seats: 12, unused: 4, freed: 2, reused: 1, freed_total: 5 },
      smartsheet: { seats: 10, unused: 4, freed: 2, reused: 0, freed_total: 3 },
      total: { seats: 22, unused: 8, freed: 4, reused: 1, freed_total: 8 },
    },
    money: null,
    J: { at: Date.UTC(2026, 11, 17, 0, 20), error: null, stale: null },
    S: { at: Date.UTC(2026, 11, 17, 0, 20), error: null, stale: null },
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
