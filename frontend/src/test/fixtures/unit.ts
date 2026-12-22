import { http } from "msw";
import type { Unit, UnitPerson } from "../../api/unit";
import { periodDays } from "../../period/period";
import { fail, ok, server } from "../server";

export interface UnitRequest {
  id: string;
  from: string;
  to: string;
}

export function person(index: number, overrides: Partial<UnitPerson> = {}): UnitPerson {
  const label = String(index).padStart(2, "0");
  return { name: `사용자 ${label}`, email: `user${label}@example.test`, count: 30 - index, last: "2026-12-09", listed: true, ...overrides };
}

const noInfo = { owner: null, progress: null, created: null, first_activity: null };

const space: Omit<Unit, "period"> = {
  owner: { name: "사용자 01", email: "user01@example.test" },
  progress: { done: 25, total: 40 },
  created: { day: "2026-03-14", estimated: true },
  first_activity: { day: "2026-11-18", before_history: true },
  id: "j:1",
  name: "스페이스 가",
  tool: "jira",
  kind: "space",
  parent: null,
  items: 25,
  people: 4,
  last_days: 0,
  persons: [person(1), person(2), person(3)],
  outsiders: 1,
  last_day: "2026-12-10",
  last_persons: [],
  children: [
    { id: "j:1:done", name: "완료", value: 15, people: 3, last_days: null, children: [] },
    { id: "j:1:indeterminate", name: "진행 중", value: 10, people: 2, last_days: null, children: [] },
  ],
};

const sheetNode = { id: "s:1", name: "시트 가", value: 60, people: 5, last_days: 1, children: [] };

const workspace: Omit<Unit, "period"> = {
  ...noInfo,
  id: "w:1",
  name: "워크스페이스 가",
  tool: "smartsheet",
  kind: "workspace",
  parent: null,
  items: 60,
  people: 5,
  last_days: 1,
  persons: [person(4)],
  outsiders: 0,
  last_day: "2026-12-09",
  last_persons: [],
  children: [sheetNode],
};

const sheet: Omit<Unit, "period"> = {
  ...noInfo,
  id: "s:1",
  name: "시트 가",
  tool: "smartsheet",
  kind: "sheet",
  parent: { id: "w:1", name: "워크스페이스 가" },
  items: 60,
  people: 5,
  last_days: 1,
  persons: [person(4)],
  outsiders: 0,
  last_day: "2026-12-09",
  last_persons: [],
  children: [{ id: "s:1:done", name: "완료", value: 60, people: 5, last_days: null, children: [] }],
};

const quietSpace: Omit<Unit, "period"> = {
  ...noInfo,
  id: "j:3",
  name: "스페이스 다",
  tool: "jira",
  kind: "space",
  parent: null,
  items: 0,
  people: 0,
  last_days: null,
  persons: [],
  outsiders: 0,
  last_day: "2026-12-05",
  last_persons: [
    { name: "사용자 05", email: "user05@example.test", count: 4 },
    { name: "사용자 06", email: "user06@example.test", count: 1 },
  ],
  children: [],
};

export const UNITS: Record<string, Omit<Unit, "period">> = { "j:1": space, "w:1": workspace, "s:1": sheet, "j:3": quietSpace };

export function unitOf(id: string, from: string, to: string, overrides: Partial<Unit> = {}): Unit {
  const base = UNITS[id];
  if (!base) throw new Error(`no synthetic unit for ${id}`);
  return { ...base, period: { from, to, days: periodDays(from, to) }, ...overrides };
}

export function serveUnit(build: (request: UnitRequest) => Unit | null = (request) => unitOf(request.id, request.from, request.to)) {
  const requests: UnitRequest[] = [];
  server.use(
    http.get("*/api/usage/unit/", ({ request }) => {
      const params = new URL(request.url).searchParams;
      const asked = { id: params.get("id") ?? "", from: params.get("from") ?? "", to: params.get("to") ?? "" };
      requests.push(asked);
      const unit = build(asked);
      return unit === null ? fail(500, "SERVER_ERROR", "서버 오류") : ok(unit);
    }),
  );
  return requests;
}
