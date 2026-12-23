import { describe, expect, it } from "vitest";
import type { Tool, TreeNode } from "../api/dashboard";
import { jiraTool, smartsheetTool } from "../test/fixtures/dashboard";
import {
  filterProjects,
  lastText,
  nextProjectSort,
  parseProjectFilter,
  parseProjectSort,
  parseProjectTool,
  projectColumns,
  projectCounts,
  projectRows,
  sortProjects,
  type ProjectRow,
} from "./rows";

const period = { from: "2026-12-01", to: "2026-12-10" };
const node = (id: string, name: string, value: number, people: number, last_days: number | null, children: TreeNode[] = []): TreeNode => ({
  id,
  name,
  value,
  people,
  last_days,
  children,
});

const jira: Tool = jiraTool(period, {
  tree: [node("j:1", "가", 25, 4, 0), node("j:2", "나", 15, 2, 9)],
  quiet: [
    { id: "j:3", name: "다", last_day: null, workspace: null },
    { id: "j:4", name: "라", last_day: "2026-11-30", workspace: null },
  ],
});

const smartsheet: Tool = smartsheetTool(period, {
  tree: [
    node("w:1", "워크 가", 70, 5, 1, [node("s:1", "시트 가", 60, 5, 1), node("s:3", "시트 다", 10, 1, 4)]),
    node("w:other", "기타", 5, 1, 2, [node("s:4", "시트 라", 5, 1, 2)]),
  ],
  quiet: [{ id: "s:2", name: "시트 나", last_day: "2026-12-05", workspace: "워크 나" }],
});

const ids = (rows: ProjectRow[]) => rows.map((row) => row.id);

describe("project rows", () => {
  it("Jira: first tree level plus quiet spaces with 0 and the days since last_day", () => {
    const rows = projectRows(jira, "j", period.to);
    expect(rows).toEqual([
      { id: "j:1", name: "가", workspace: null, owner: null, progress: null, people: 4, items: 25, lastDays: 0, quiet: false },
      { id: "j:2", name: "나", workspace: null, owner: null, progress: null, people: 2, items: 15, lastDays: 9, quiet: false },
      { id: "j:3", name: "다", workspace: null, owner: null, progress: null, people: 0, items: 0, lastDays: null, quiet: true },
      { id: "j:4", name: "라", workspace: null, owner: null, progress: null, people: 0, items: 0, lastDays: 10, quiet: true },
    ]);
  });

  it("Smartsheet: sheets under each workspace with the workspace name, quiet sheets with theirs", () => {
    const rows = projectRows(smartsheet, "s", period.to);
    expect(rows.map((row) => [row.id, row.workspace, row.items])).toEqual([
      ["s:1", "워크 가", 60],
      ["s:3", "워크 가", 10],
      ["s:4", "기타", 5],
      ["s:2", "워크 나", 0],
    ]);
    expect(rows[3].lastDays).toBe(5);
  });

  it("counts 전체 · 활동 · 활동 없음 and filters with the name search", () => {
    const rows = projectRows(jira, "j", period.to);
    expect(projectCounts(rows)).toEqual({ all: 4, active: 2, quiet: 2 });
    expect(ids(filterProjects(rows, "quiet", ""))).toEqual(["j:3", "j:4"]);
    expect(ids(filterProjects(rows, "active", ""))).toEqual(["j:1", "j:2"]);
    expect(ids(filterProjects(rows, "all", " 라 "))).toEqual(["j:4"]);
  });

  it("sorts by 활동 건수 desc by default, empty values last, ties by name", () => {
    const rows = projectRows(smartsheet, "s", period.to);
    expect(ids(sortProjects(rows, null))).toEqual(["s:1", "s:3", "s:4", "s:2"]);
    expect(ids(sortProjects(rows, { column: "items", direction: "asc" }))).toEqual(["s:2", "s:4", "s:3", "s:1"]);
    expect(ids(sortProjects(rows, { column: "ws", direction: "desc" }))).toEqual(["s:2", "s:1", "s:3", "s:4"]);
    expect(ids(sortProjects(rows, { column: "ws", direction: "asc" }))).toEqual(["s:4", "s:1", "s:3", "s:2"]);
    const jiraRows = projectRows(jira, "j", period.to);
    expect(ids(sortProjects(jiraRows, { column: "last", direction: "asc" }))).toEqual(["j:4", "j:2", "j:1", "j:3"]);
    expect(ids(sortProjects(jiraRows, { column: "last", direction: "desc" }))).toEqual(["j:1", "j:2", "j:4", "j:3"]);
    expect(ids(sortProjects(jiraRows, { column: "name", direction: "desc" }))).toEqual(["j:4", "j:3", "j:2", "j:1"]);
  });

  it("reads the URL values and cycles a column asc, desc, off", () => {
    expect(parseProjectTool(null)).toBe("j");
    expect(parseProjectTool("s")).toBe("s");
    expect(parseProjectTool("both")).toBe("j");
    expect(parseProjectFilter("quiet")).toBe("quiet");
    expect(parseProjectFilter("idle")).toBe("all");
    expect(parseProjectSort("people:desc", "j")).toEqual({ column: "people", direction: "desc" });
    expect(parseProjectSort("ws:asc", "j")).toBeNull();
    expect(parseProjectSort("ws:asc", "s")).toEqual({ column: "ws", direction: "asc" });
    expect(parseProjectSort("jl:asc", "s")).toBeNull();
    const asc = nextProjectSort(null, "people");
    expect(asc).toEqual({ column: "people", direction: "asc" });
    const desc = nextProjectSort(asc, "people");
    expect(desc).toEqual({ column: "people", direction: "desc" });
    expect(nextProjectSort(desc, "people")).toBeNull();
  });

  it("takes the owner name and the 완료율 percent for both tools [f5-2차-2 f5-14]", () => {
    const withInfo = jiraTool(period, {
      tree: [{ ...node("j:1", "가", 25, 4, 0), owner: { name: "오너", email: "o@x.test" }, progress: { done: 1, total: 3 } }],
      quiet: [{ id: "j:3", name: "다", last_day: null, workspace: null, owner: null, progress: { done: 0, total: 5 } }],
    });
    const rows = projectRows(withInfo, "j", period.to);
    expect(rows.map((row) => [row.owner, row.progress])).toEqual([
      ["오너", 33],
      [null, 0],
    ]);
    expect(projectColumns("j")).toEqual(["name", "owner", "people", "items", "progress", "last"]);
    expect(projectColumns("s")).toEqual(["name", "ws", "owner", "people", "items", "progress", "last"]);
    const sheet = smartsheetTool(period, {
      tree: [
        node("w:1", "워크", 1, 1, 0, [
          { ...node("s:1", "시트", 1, 1, 0), progress: { done: 6, total: 8 } },
          { ...node("s:2", "상태 없는 시트", 1, 1, 0), progress: null },
        ]),
      ],
      quiet: [],
    });
    expect(projectRows(sheet, "s", period.to).map((row) => row.progress)).toEqual([75, null]);
    const subtasksLeftOut = jiraTool(period, { tree: [{ ...node("j:1", "가", 25, 4, 0), progress: { done: 2, total: 4 } }], quiet: [] });
    expect(projectRows(subtasksLeftOut, "j", period.to)[0].progress).toBe(50);
  });

  it("writes 기록 없음 for a quiet unit without any activity", () => {
    const [active, , quiet, old] = projectRows(jira, "j", period.to);
    expect(lastText(active)).toBe("오늘");
    expect(lastText(quiet)).toBe("기록 없음");
    expect(lastText(old)).toBe("10일 전");
  });
});
