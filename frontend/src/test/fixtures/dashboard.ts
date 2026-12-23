import { http } from "msw";
import type { Dashboard, JiraRisk, Person, Tool, ToolStatus } from "../../api/dashboard";
import { periodDays, presetRange, todayKst } from "../../period/period";
import { ok, server } from "../server";

export interface Period {
  from: string;
  to: string;
}

function shiftDay(day: string, days: number) {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function dailyOf(period: Period, values: number[]) {
  return Array.from({ length: periodDays(period.from, period.to) }, (_, index) => ({
    day: shiftDay(period.from, index),
    value: values[index % values.length],
  }));
}

export function jiraTool(period: Period, overrides: Partial<Tool> = {}): Tool {
  return {
    accounts: 12,
    accounts_note: null,
    used: 8,
    unused: 4,
    outsiders: 1,
    items: 40,
    account_items: 38,
    per_person: 5,
    levels: [
      { key: "space", total: 6, active: 4 },
      { key: "project", total: 6, active: 4 },
      { key: "ticket", total: null, active: 40 },
    ],
    tree: [
      {
        id: "j:1",
        name: "스페이스 가",
        value: 25,
        people: 4,
        last_days: 0,
        owner: { name: "사용자 01", email: "user01@example.test" },
        progress: { done: 25, total: 40 },
        created: { day: "2026-03-14", estimated: true },
        first_activity: { day: "2026-11-18", before_history: true },
        children: [
          { id: "j:1:done", name: "완료", value: 15, people: 3, last_days: null, children: [] },
          { id: "j:1:indeterminate", name: "진행 중", value: 10, people: 2, last_days: null, children: [] },
        ],
      },
      {
        id: "j:2",
        name: "스페이스 나",
        value: 15,
        people: 2,
        last_days: 9,
        owner: { name: "사용자 02", email: "user02@example.test" },
        progress: { done: 3, total: 12 },
        created: null,
        first_activity: null,
        children: [{ id: "j:2:new", name: "할 일", value: 15, people: 2, last_days: null, children: [] }],
      },
    ],
    daily: dailyOf(period, [3, 0, 5, 2]),
    top: [
      { id: "j:1", name: "스페이스 가", value: 25 },
      { id: "j:2", name: "스페이스 나", value: 15 },
    ],
    quiet: [{ id: "j:3", name: "스페이스 다", last_day: null, workspace: null }],
    reclaim: {
      target: 3,
      reclaimed: 1,
      new: 2,
      remaining: 4,
      note: null,
      reclaimed_list: [
        {
          name: "사용자 07",
          email: "user07@example.test",
          day: shiftDay(period.to, -2),
          prev_day: shiftDay(period.to, -3),
          kind: "changed",
          reason: "inactive",
          changed_at: null,
          detail: null,
          source: "snapshot",
          actor: null,
          last: null,
        },
      ],
      new_list: [{ name: "사용자 11", email: "user11@example.test", day: shiftDay(period.to, -1) }],
    },
    history_from: "2026-01-01",
    fill_pending: 0,
    seat_months: [],
    ...overrides,
  };
}

export function smartsheetTool(period: Period, overrides: Partial<Tool> = {}): Tool {
  return {
    accounts: 10,
    accounts_note: null,
    used: 6,
    unused: 4,
    outsiders: 0,
    items: 60,
    account_items: 60,
    per_person: 10,
    levels: [
      { key: "workspace", total: 3, active: 2 },
      { key: "sheet", total: 9, active: 5 },
      { key: "row", total: null, active: 60 },
    ],
    tree: [
      {
        id: "w:1",
        name: "워크스페이스 가",
        value: 60,
        people: 5,
        last_days: 1,
        children: [
          {
            id: "s:1",
            name: "시트 가",
            value: 60,
            people: 5,
            last_days: 1,
            owner: { name: "사용자 04", email: "user04@example.test" },
            progress: null,
            created: { day: "2026-05-01", estimated: false },
            first_activity: null,
            children: [{ id: "s:1:done", name: "완료", value: 60, people: 5, last_days: null, children: [] }],
          },
        ],
      },
    ],
    daily: dailyOf(period, [4, 1, 0, 6]),
    top: [{ id: "s:1", name: "시트 가", value: 60 }],
    quiet: [{ id: "s:2", name: "시트 나", last_day: shiftDay(period.from, -5), workspace: "워크스페이스 나" }],
    reclaim: {
      target: 2,
      reclaimed: 1,
      new: 0,
      remaining: 4,
      note: null,
      reclaimed_list: [
        {
          name: "사용자 08",
          email: "user08@example.test",
          day: shiftDay(period.to, -4),
          prev_day: shiftDay(period.to, -5),
          kind: "changed",
          reason: "seat_changed",
          changed_at: `${shiftDay(period.to, -4)}T02:30:00Z`,
          detail: null,
          source: "snapshot",
          actor: null,
          last: shiftDay(period.from, -3),
        },
      ],
      new_list: [],
    },
    history_from: "2026-01-01",
    fill_pending: 0,
    seat_months: [],
    ...overrides,
  };
}

const persons: Person[] = [
  {
    name: "사용자 01",
    email: "user01@example.test",
    j: { used: false, last: null, count: 0, units: [] },
    s: { used: true, last: "2026-12-16", count: 12, units: [["시트 가", 12]] },
  },
  {
    name: "사용자 02",
    email: "user02@example.test",
    j: { used: true, last: "2026-12-17", count: 9, units: [["스페이스 가", 9]] },
    s: null,
  },
];

export function jiraRisk(index: number, overrides: Partial<JiraRisk> = {}): JiraRisk {
  return {
    key: `ABC-${index}`,
    project: "스페이스 가",
    summary: `합성 리스크 ${index}`,
    assignee: "사용자 02",
    due: "2026-12-05",
    overdue_days: 5,
    priority: "High",
    flagged: false,
    status: "진행 중",
    updated: "2026-12-09",
    url: `https://example-jira.test/browse/ABC-${index}`,
    ...overrides,
  };
}

const healthy: ToolStatus = { at: Date.UTC(2026, 11, 17, 0, 20), error: null, stale: null, last_run: null, fill_error: null };

export function buildDashboard(period: Period, overrides: Partial<Dashboard> = {}): Dashboard {
  const days = periodDays(period.from, period.to);
  return {
    today: period.to,
    period: { ...period, days },
    prev: { from: shiftDay(period.from, -days), to: shiftDay(period.from, -1), covered: { jira: days, smartsheet: days } },
    max_days: 365,
    tools: { jira: jiraTool(period), smartsheet: smartsheetTool(period) },
    reclaim_total: { target: 5, reclaimed: 2, new: 2, remaining: 8 },
    persons,
    risk: [{ t: "일정", sh: "시트 가", as: "사용자 02", ro: "R", desc: "합성 설명", st: "진행 중", m: "2026-12-16" }],
    risk_jira: [jiraRisk(1)],
    risk_jira_total: { overdue_open: 803, open_total: 1200, day: period.to },
    J: healthy,
    S: healthy,
    site: { jira: "example-jira", smartsheet: "예시 플랜" },
    tv_enabled: true,
    ...overrides,
  };
}

export function serveDashboard(build: (period: Period) => Dashboard = (period) => buildDashboard(period)) {
  const requests: Period[] = [];
  server.use(
    http.get("*/api/usage/dashboard/", ({ request }) => {
      const params = new URL(request.url).searchParams;
      const asked = { from: params.get("from") ?? "", to: params.get("to") ?? "" };
      requests.push(asked);
      const period = asked.from && asked.to ? asked : presetRange(30, todayKst());
      return ok(build(period));
    }),
  );
  return requests;
}
