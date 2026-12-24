import { http } from "msw";
import type { PeopleWork, PeopleWorkTool, WorkPerson, WorkTicket, WorkTickets, WorkUnit } from "../../api/peopleWork";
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
    start_date: null,
    start_is_created: null,
    end_date: null,
    activity: 6,
    ...overrides,
  };
}

export function sheetUnit(overrides: Partial<WorkUnit> = {}): WorkUnit {
  return {
    tool: "smartsheet",
    id: "s:20001",
    name: "합성 시트 가",
    task_total: null,
    todo: null,
    doing: null,
    done: null,
    rate: null,
    overdue: null,
    sheet_rate: null,
    start_date: null,
    start_is_created: null,
    end_date: null,
    activity: 1,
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
    start_date: null,
    start_is_created: null,
    end_date: null,
    activity: 6,
    activity_jira: 6,
    activity_smartsheet: 0,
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

export function workTicket(overrides: Partial<WorkTicket> = {}): WorkTicket {
  return {
    key: "SYN-1",
    url: "https://jira.example.com/browse/SYN-1",
    summary: "합성 티켓 하나",
    parent_key: null,
    parent_summary: null,
    stage: "doing",
    start_date: "2026-12-03",
    start_is_created: false,
    end_date: "2026-12-20",
    done_date: null,
    overdue: false,
    priority: "Medium",
    updated_at: "2026-12-09T05:00:00+00:00",
    ...overrides,
  };
}

export interface TicketRequest {
  person: string | null;
  stage: string | null;
  unit: string | null;
  start: string | null;
  end: string | null;
  page: string | null;
}

export function serveWorkTickets(build: (request: TicketRequest) => WorkTickets) {
  const requests: TicketRequest[] = [];
  server.use(
    http.get("*/api/usage/people-work/tickets/", ({ request }) => {
      const params = new URL(request.url).searchParams;
      const asked: TicketRequest = {
        person: params.get("person"),
        stage: params.get("stage"),
        unit: params.get("unit"),
        start: params.get("start"),
        end: params.get("end"),
        page: params.get("page"),
      };
      requests.push(asked);
      return ok(build(asked));
    }),
  );
  return requests;
}
