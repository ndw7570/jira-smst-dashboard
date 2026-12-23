import { http } from "msw";
import type { PeopleWork, PeopleWorkTool, WorkPerson, WorkUnit } from "../../api/peopleWork";
import { periodDays } from "../../period/period";
import { ok, operator, server, type MeBody } from "../server";

export const workAdmin: MeBody & { people_work_enabled: boolean } = { ...operator, tier: "admin", people_work_enabled: true };

export function serveMe(body: MeBody & { people_work_enabled?: boolean }) {
  server.use(http.get("*/users/me/", () => ok(body)));
}

export function workUnit(overrides: Partial<WorkUnit> = {}): WorkUnit {
  return {
    tool: "jira",
    id: "j:10001",
    name: "합성 스페이스 가",
    task_total: 4,
    todo: 1,
    doing: 1,
    done: 2,
    rate: 50,
    overdue: 0,
    activity: 6,
    ...overrides,
  };
}

export function workPerson(days: number, overrides: Partial<WorkPerson> = {}): WorkPerson {
  return {
    key: "a@example.com",
    name: "가나다",
    email: "a@example.com",
    tools: ["jira"],
    unit_count: 1,
    task_total: 4,
    todo: 1,
    doing: 1,
    done: 2,
    rate: 50,
    overdue: 0,
    activity: 6,
    active_days: 3,
    last_activity_day: null,
    daily: Array.from({ length: days }, (_, index) => (index % 3 === 0 ? 2 : 0)),
    units: [workUnit()],
    ...overrides,
  };
}

export interface WorkRequest {
  start: string;
  end: string;
  tool: string;
}

export function servePeopleWork(build: (days: number, tool: PeopleWorkTool) => PeopleWork) {
  const requests: WorkRequest[] = [];
  server.use(
    http.get("*/api/usage/people-work/", ({ request }) => {
      const params = new URL(request.url).searchParams;
      const asked = { start: params.get("start") ?? "", end: params.get("end") ?? "", tool: params.get("tool") ?? "" };
      requests.push(asked);
      return ok(build(periodDays(asked.start, asked.end), asked.tool as PeopleWorkTool));
    }),
  );
  return requests;
}
