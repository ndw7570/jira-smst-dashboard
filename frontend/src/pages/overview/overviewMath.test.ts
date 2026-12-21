import { describe, expect, it } from "vitest";
import type { Person, TreeNode } from "../../api/dashboard";
import { concentration, divHalfUp, idleSpans, orderedStates, projectNodes, weekdaySums } from "./overviewMath";

const node = (id: string, value: number, children: TreeNode[] = []): TreeNode => ({
  id,
  name: id,
  value,
  people: 1,
  last_days: 0,
  children,
});

const counted = (j: number, s: number): Person => ({
  name: `${j}-${s}`,
  email: "",
  j: { used: j > 0, last: null, count: j, units: [] },
  s: { used: s > 0, last: null, count: s, units: [] },
});

describe("overview math", () => {
  it("rounds half up", () => {
    expect(divHalfUp(15, 2)).toBe(8);
    expect(divHalfUp(14, 4)).toBe(4);
    expect(divHalfUp(5, 0)).toBe(0);
  });

  it("finds the first person at 80% of the activity, leaving out zeros", () => {
    expect(concentration([counted(40, 0), counted(0, 0), counted(20, 20), counted(10, 0), counted(5, 5)])).toEqual({
      values: [40, 40, 10, 10],
      total: 100,
      top80: 2,
    });
    expect(concentration([counted(0, 0)]).total).toBe(0);
  });

  it("buckets unused people by the later last day and keeps 기록 전 for none or before history", () => {
    const idle = (j: string | null, s: string | null): Person => ({
      name: "",
      email: "",
      j: { used: false, last: j, count: 0, units: [] },
      s: { used: false, last: s, count: 0, units: [] },
    });
    const persons = [
      idle("2026-12-10", null),
      idle("2026-11-01", "2026-11-10"),
      idle("2026-10-11", null),
      idle("2026-09-10", null),
      idle(null, null),
      idle("2025-12-01", null),
      counted(3, 0),
    ];
    expect(idleSpans(persons, "2026-12-10", "2026-01-01")).toEqual([2, 1, 0, 1, 2]);
  });

  it("adds daily values by weekday from Monday", () => {
    const daily = ["2026-12-07", "2026-12-08", "2026-12-13", "2026-12-14"].map((day, index) => ({ day, value: index + 1 }));
    expect(weekdaySums(daily)).toEqual([1 + 4, 2, 0, 0, 0, 0, 3]);
  });

  it("opens Smartsheet workspaces to sheets ordered by activity and orders the states light to dark", () => {
    const tree = [node("w:1", 30, [node("s:1", 10), node("s:2", 20)]), node("w:2", 15, [node("s:3", 15)])];
    expect(projectNodes("smartsheet", tree).map((item) => item.id)).toEqual(["s:2", "s:3", "s:1"]);
    const unit = node("j:1", 9, [node("j:1:done", 3), node("j:1:other", 1), node("j:1:new", 5)]);
    expect(orderedStates("jira", unit).map((item) => item.id)).toEqual(["j:1:new", "j:1:done", "j:1:other"]);
  });
});
