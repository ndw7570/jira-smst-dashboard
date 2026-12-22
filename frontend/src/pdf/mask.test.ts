import { describe, expect, it } from "vitest";
import { buildDashboard, jiraRisk, jiraTool, smartsheetTool } from "../test/fixtures/dashboard";
import { maskDashboard, maskName } from "./mask";

describe("report name mask, same cases as the server tv mask [f5-2차-9 f4-32]", () => {
  it.each([
    ["김민준", "김○준"],
    ["  이서연 ", "이○연"],
    ["남궁민수", "남○○수"],
    ["김민", "김○"],
    ["hong.gd", "HO***d"],
    ["Hong", "HO***g"],
    ["John Smith", "JO***h"],
    ["_svc", "이름 없음"],
    ["9f2c-0001", "이름 없음"],
    ["712020:abc", "이름 없음"],
    ["  ", "이름 없음"],
    ["", "이름 없음"],
    [null, "이름 없음"],
    [undefined, "이름 없음"],
  ])("shapes %j as %j", (name, masked) => {
    expect(maskName(name)).toBe(masked);
  });

  it.each([
    ["Lee", "L***"],
    ["Li", "L***"],
    ["J", "J***"],
  ])("keeps only the first letter of a short latin word: %j", (name, masked) => {
    expect(maskName(name)).toBe(masked);
  });

  it.each([
    ["a@x.test", "A***"],
    ["j.kim", "J***"],
    ["john2", "JO***"],
  ])("never leaks a non-letter: %j", (name, masked) => {
    expect(maskName(name)).toBe(masked);
  });

  it.each([
    ["남궁민수", "남○○수"],
    ["남궁민수아", "남○○아"],
  ])("keeps at most two dots: %j", (name, masked) => {
    expect(maskName(name)).toBe(masked);
  });

  it.each([
    ["홍길동/개발팀", "홍○동/개발팀"],
    ["홍길동(퇴사)", "홍○동(퇴사)"],
    ["Hong[ext]", "HO***g[ext]"],
    ["/개발팀", "이름 없음"],
    ["홍 길동", "홍○동"],
  ])("hides only the name before a tag and does not cut at a space: %j", (name, masked) => {
    expect(maskName(name)).toBe(masked);
  });

  it.each([
    ["山田", "山○"],
    ["山田太郎", "山○○郎"],
    ["ㄱ나", "ㄱ○"],
  ])("keeps first and last for uncased scripts: %j", (name, masked) => {
    expect(maskName(name)).toBe(masked);
  });
});

describe("report mask of owners and Jira risk [f5-2차-9]", () => {
  it("masks tree and quiet owners, drops their email, and masks the Jira risk assignee", () => {
    const period = { from: "2026-12-01", to: "2026-12-10" };
    const data = buildDashboard(period, {
      tools: {
        jira: jiraTool(period, {
          quiet: [{ id: "j:3", name: "다", last_day: null, workspace: null, owner: { name: "이서연", email: "s@x.test" } }],
        }),
        smartsheet: smartsheetTool(period),
      },
      risk_jira: [jiraRisk(1, { assignee: "김민준" }), jiraRisk(2, { assignee: "" })],
    });
    const masked = maskDashboard(data);
    expect(masked.tools.jira?.tree[0].owner).toEqual({ name: "사○○", email: "" });
    expect(masked.tools.jira?.tree[0].children[0].owner).toBeUndefined();
    expect(masked.tools.jira?.quiet[0].owner).toEqual({ name: "이○연", email: "" });
    expect(masked.tools.smartsheet?.tree[0].children[0].owner).toEqual({ name: "사○○", email: "" });
    expect(masked.risk_jira?.map((row) => row.assignee)).toEqual(["김○준", ""]);
    expect(maskDashboard(buildDashboard(period, { risk_jira: null })).risk_jira).toBeNull();
  });
});

describe("report mask of who changed an account [v0.0.5.4 f5-2차-1]", () => {
  it("masks the actor of a reclaimed row and leaves an empty actor alone", () => {
    const period = { from: "2026-12-01", to: "2026-12-10" };
    const base = jiraTool(period);
    const [first] = base.reclaim.reclaimed_list;
    const data = buildDashboard(period, {
      tools: {
        jira: jiraTool(period, {
          reclaim: { ...base.reclaim, reclaimed_list: [{ ...first, actor: "홍길동" }, { ...first, actor: null }] },
        }),
        smartsheet: smartsheetTool(period),
      },
    });
    const rows = maskDashboard(data).tools.jira?.reclaim.reclaimed_list ?? [];
    expect(rows.map((row) => row.actor)).toEqual(["홍○동", null]);
  });
});
