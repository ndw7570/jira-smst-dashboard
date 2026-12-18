import { http } from "msw";
import type { Day } from "../../api/day";
import { fail, ok, server } from "../server";

export interface DayRequest {
  tool: string;
  day: string;
}

export function dayOf(tool: Day["tool"], day: string, overrides: Partial<Day> = {}): Day {
  const unit = tool === "jira" ? { id: "j:1", name: "스페이스 가" } : { id: "s:1", name: "시트 가" };
  return {
    tool,
    day,
    items: 3,
    people: 2,
    persons: [
      { name: "사용자 01", email: "user01@example.test", count: 2 },
      { name: "사용자 02", email: "user02@example.test", count: 1 },
    ],
    outsiders: 1,
    units: [{ ...unit, value: 3, people: 2 }],
    ...overrides,
  };
}

export function serveDay(build: (request: DayRequest) => Day | null = (request) => dayOf(request.tool as Day["tool"], request.day)) {
  const requests: DayRequest[] = [];
  server.use(
    http.get("*/api/usage/day/", ({ request }) => {
      const params = new URL(request.url).searchParams;
      const asked = { tool: params.get("tool") ?? "", day: params.get("day") ?? "" };
      requests.push(asked);
      const day = build(asked);
      return day === null ? fail(500, "SERVER_ERROR", "서버 오류") : ok(day);
    }),
  );
  return requests;
}
