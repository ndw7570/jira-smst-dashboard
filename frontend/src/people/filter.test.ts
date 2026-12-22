import { describe, expect, it } from "vitest";
import type { Person, PersonTool } from "../api/dashboard";
import {
  columnOrder,
  filterCounts,
  filterPersons,
  formatSort,
  nextSort,
  parseFilter,
  parseSort,
  parseTool,
  shownSort,
  tableColumns,
  sortPersons,
  toolColumns,
} from "./filter";

const tool = (used: boolean, last: string | null, count: number): PersonTool => ({ used, last, count, units: [] });
const person = (name: string, j: PersonTool | null, s: PersonTool | null): Person => ({
  name,
  email: `${name}@example.test`,
  j,
  s,
});

const rows = [
  person("다", tool(true, "2026-12-10", 5), null),
  person("가", tool(false, null, 0), tool(true, "2026-12-12", 9)),
  person("나", null, tool(false, null, 0)),
  person("라", tool(true, "2026-12-10", 2), tool(true, "2026-12-01", 1)),
];
const names = (list: Person[]) => list.map((item) => item.name);

describe("filter", () => {
  it("counts a person in 미사용 and 사용 when the tools differ", () => {
    expect(filterCounts(rows)).toEqual({ all: 4, idle: 2, used: 3 });
  });

  it("filters by state and searches name and email, case-insensitive", () => {
    expect(names(filterPersons(rows, "idle", ""))).toEqual(["가", "나"]);
    expect(names(filterPersons(rows, "used", ""))).toEqual(["다", "가", "라"]);
    expect(names(filterPersons(rows, "all", " 라@EXAMPLE "))).toEqual(["라"]);
    expect(names(filterPersons(rows, "idle", "다"))).toEqual([]);
  });

  it("falls back to 전체 and no sort for unknown URL values", () => {
    expect(parseFilter("x")).toBe("all");
    expect(parseFilter("idle")).toBe("idle");
    expect(parseSort("jl:up")).toBeNull();
    expect(parseSort("zz:asc")).toBeNull();
    expect(parseSort(null)).toBeNull();
    expect(formatSort(parseSort("jl:desc"))).toBe("jl:desc");
  });

  it("cycles asc, desc, off and restarts on another column", () => {
    const asc = nextSort(null, "jl");
    expect(asc).toEqual({ column: "jl", direction: "asc" });
    const desc = nextSort(asc, "jl");
    expect(desc).toEqual({ column: "jl", direction: "desc" });
    expect(nextSort(desc, "jl")).toBeNull();
    expect(nextSort(desc, "sc")).toEqual({ column: "sc", direction: "asc" });
  });
});

describe("sortPersons", () => {
  it("keeps response order without a sort", () => {
    expect(names(sortPersons(rows, null))).toEqual(["다", "가", "나", "라"]);
  });

  it("puts empty values last in both directions and ties by name", () => {
    expect(names(sortPersons(rows, { column: "jl", direction: "asc" }))).toEqual(["다", "라", "가", "나"]);
    expect(names(sortPersons(rows, { column: "jl", direction: "desc" }))).toEqual(["다", "라", "가", "나"]);
    expect(names(sortPersons(rows, { column: "jc", direction: "desc" }))).toEqual(["다", "라", "가", "나"]);
    expect(names(sortPersons(rows, { column: "sc", direction: "asc" }))).toEqual(["나", "라", "가", "다"]);
  });

  it("sorts status 미사용 before 사용 ascending and by name", () => {
    expect(names(sortPersons(rows, { column: "js", direction: "asc" }))).toEqual(["가", "다", "라", "나"]);
    expect(names(sortPersons(rows, { column: "name", direction: "desc" }))).toEqual(["라", "다", "나", "가"]);
  });

  it("does not change the input", () => {
    const copy = [...rows];
    sortPersons(rows, { column: "name", direction: "asc" });
    expect(rows).toEqual(copy);
  });
});

describe("tool choice", () => {
  it("reads j and s from the URL and falls back to both", () => {
    expect(parseTool("j")).toBe("j");
    expect(parseTool("s")).toBe("s");
    expect(parseTool(null)).toBe("both");
    expect(parseTool("x")).toBe("both");
  });

  it("keeps only people with an account in the chosen tool and counts by that tool", () => {
    expect(filterCounts(rows, "j")).toEqual({ all: 3, idle: 1, used: 2 });
    expect(filterCounts(rows, "s")).toEqual({ all: 3, idle: 1, used: 2 });
    expect(names(filterPersons(rows, "all", "", "j"))).toEqual(["다", "가", "라"]);
    expect(names(filterPersons(rows, "idle", "", "j"))).toEqual(["가"]);
    expect(names(filterPersons(rows, "used", "", "s"))).toEqual(["가", "라"]);
    expect(names(filterPersons(rows, "idle", "", "both"))).toEqual(["가", "나"]);
  });

  it("shows only the chosen tool's columns and drops a sort on a hidden column", () => {
    expect(toolColumns("both")).toEqual(["js", "jl", "jc", "name", "ss", "sl", "sc"]);
    expect(toolColumns("j")).toEqual(["js", "jl", "jc", "name"]);
    expect(toolColumns("s")).toEqual(["name", "ss", "sl", "sc"]);
    expect(shownSort({ column: "sc", direction: "asc" }, "j")).toBeNull();
    expect(shownSort({ column: "name", direction: "asc" }, "j")).toEqual({ column: "name", direction: "asc" });
    expect(shownSort({ column: "jc", direction: "desc" }, "both")).toEqual({ column: "jc", direction: "desc" });
  });
});

describe("people column order [f5 v0.0.5-1차-4]", () => {
  it("mirrors both tools on a wide screen and puts the name first otherwise", () => {
    expect(columnOrder("both", true)).toEqual(["js", "jl", "jc", "name", "sc", "sl", "ss"]);
    expect(columnOrder("both", false)).toEqual(["name", "js", "jl", "jc", "ss", "sl", "sc"]);
    expect(columnOrder("j", true)).toEqual(["name", "js", "jl", "jc"]);
    expect(columnOrder("s", true)).toEqual(["name", "ss", "sl", "sc"]);
  });

  it("adds the activity bars next to the counts on a wide screen only [f5-2차-12]", () => {
    expect(tableColumns("both", true)).toEqual(["js", "jl", "jc", "jb", "name", "sb", "sc", "sl", "ss"]);
    expect(tableColumns("both", false)).toEqual(["name", "js", "jl", "jc", "ss", "sl", "sc"]);
    expect(tableColumns("j", true)).toEqual(["name", "js", "jl", "jc", "jb"]);
    expect(tableColumns("s", true)).toEqual(["name", "ss", "sl", "sc", "sb"]);
    expect(tableColumns("j", false)).toEqual(["name", "js", "jl", "jc"]);
  });
});
