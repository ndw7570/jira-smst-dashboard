import { describe, expect, it } from "vitest";
import type { Person, TreeNode } from "../../api/dashboard";
import { concentration, orderedStates, projectNodes, weekdaySums } from "./overviewMath";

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
  it("finds the first person at 80% of the activity, leaving out zeros", () => {
    expect(concentration([counted(40, 0), counted(0, 0), counted(20, 20), counted(10, 0), counted(5, 5)])).toEqual({
      values: [40, 40, 10, 10],
      total: 100,
      top80: 2,
    });
    expect(concentration([counted(0, 0)]).total).toBe(0);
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
