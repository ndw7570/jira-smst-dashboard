import { describe, expect, it } from "vitest";
import type { Person, PersonTool } from "../api/dashboard";
import { filterCounts, filterPersons, formatSort, nextSort, parseFilter, parseSort, sortPersons } from "./filter";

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
