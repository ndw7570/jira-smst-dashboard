import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { R } from "../api/types";
import { dailyTrend, riskRows, staleSpaces, statusDist, topProjects } from "./activity";
import { cardStats } from "./cards";
import { fmtLast } from "./format";
import { filterCounts, peopleRows, type PeopleView } from "./people";

process.env.TZ = "Asia/Seoul";

function readJson(relative: string) {
  return JSON.parse(readFileSync(fileURLToPath(new URL(relative, import.meta.url)), "utf8"));
}

const golden: R = readJson("../../../backend/usage/tests/golden/expected.json");
const expected = readJson("../../test/golden/expected_view.json");

type PeopleCase = { view: PeopleView; keys: string[] };

const inputs: [string, R, string][] = [
  ["golden", golden, "golden"],
  ["widened", expected.widened, "widenedOut"],
  ["degraded", expected.degraded, "degradedOut"],
  ["noData", expected.noData, "noDataOut"],
];

describe("view aggregations match the original render functions", () => {
  it("was generated in the same time zone the tests run in", () => {
    expect(expected.tz).toBe(process.env.TZ);
    expect(new Date(golden.now).getTimezoneOffset()).toBe(-540);
  });

  it.each(inputs)("cardStats on %s", (_name, r, key) => {
    const want = expected[key].cards;
    expect(cardStats(r, "jira")).toEqual(want.jira);
    expect(cardStats(r, "smartsheet")).toEqual(want.smartsheet);
  });

  it.each(inputs)("chart aggregations on %s", (_name, r, key) => {
    const want = expected[key].usage3;
    const chart = (tool: "jira" | "smartsheet") => {
      const top = topProjects(r, tool);
      const trend = dailyTrend(r, tool);
      const dist = statusDist(r, tool);
      return top && trend && dist ? { top, trend, dist } : null;
    };
    expect(chart("jira")).toEqual(want.jira);
    expect(chart("smartsheet")).toEqual(want.smartsheet);
    expect(staleSpaces(r)).toEqual(want.stale);
    expect(riskRows(r)).toEqual(want.risk);
  });

  it("filterCounts on golden and on missing tools", () => {
    expect(filterCounts(golden)).toEqual(expected.golden.filterCounts);
    expect(filterCounts(expected.noData)).toEqual(expected.noDataOut.filterCounts);
  });

  it("peopleRows default view gives the original rows, cells and details", () => {
    expect(peopleRows(golden, { f: "all", q: "", sort: null })).toEqual(expected.golden.rows);
  });

  const peopleCases: [string, PeopleCase][] = expected.golden.peopleCases.map((c: PeopleCase) => [
    JSON.stringify(c.view),
    c,
  ]);

  it.each(peopleCases)("peopleRows order for %s", (_label, c) => {
    expect(peopleRows(golden, c.view).map((row) => row.key)).toEqual(c.keys);
  });

  it("fmtLast matches the original last-activity text", () => {
    for (const c of expected.fmtLast as { ms: number | null; now: number; out: unknown }[]) {
      expect(fmtLast(c.ms, c.now)).toEqual(c.out);
    }
  });

  it("takes each person's state from R as-is", () => {
    const flipped: R = structuredClone(golden);
    flipped.persons.forEach((p) => {
      if (p.j) p.j.st = "none";
    });
    expect(peopleRows(flipped, { f: "none", q: "", sort: null })).toHaveLength(
      flipped.persons.filter((p) => p.j || p.s?.st === "none").length,
    );
  });
});
