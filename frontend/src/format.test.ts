import { describe, expect, it } from "vitest";
import type { ReclaimedAccount } from "./api/dashboard";
import { agoText, dayDot, daysAgo, md, mdDot, pctHalfUp, reasonKo, reclaimDay } from "./format";

const removed = (overrides: Partial<ReclaimedAccount>): ReclaimedAccount => ({
  name: "사용자 01",
  email: "user01@example.test",
  day: null,
  prev_day: null,
  kind: null,
  reason: null,
  changed_at: null,
  detail: null,
  source: null,
  actor: null,
  last: null,
  ...overrides,
});

describe("pctHalfUp", () => {
  it("rounds 0.5 up and gives 0 for an empty whole", () => {
    expect(pctHalfUp(1, 8)).toBe(13);
    expect(pctHalfUp(1, 40)).toBe(3);
    expect(pctHalfUp(3, 200)).toBe(2);
    expect(pctHalfUp(1, 3)).toBe(33);
    expect(pctHalfUp(2, 3)).toBe(67);
    expect(pctHalfUp(4, 12)).toBe(33);
    expect(pctHalfUp(5, 0)).toBe(0);
  });
});

describe("days", () => {
  it("formats MM-DD and MM.DD", () => {
    expect(md("2026-12-07")).toBe("12-07");
    expect(mdDot("2026-12-07")).toBe("12.07");
  });

  it("drops the year only for this year against the KST today", () => {
    expect(dayDot("2026-12-07", "2026-12-24")).toBe("12.07");
    expect(dayDot("2026-01-01", "2026-12-24")).toBe("01.01");
    expect(dayDot("2027-01-15", "2026-12-24")).toBe("27.01.15");
    expect(dayDot("2025-12-30", "2026-12-24")).toBe("25.12.30");
    expect(dayDot("2026-12-31", "2027-01-01")).toBe("26.12.31");
  });

  it("says 오늘 · n일 전 · 활동 없음 against the end day", () => {
    expect(daysAgo("2026-12-17", "2026-12-17")).toBe("오늘");
    expect(daysAgo("2026-12-15", "2026-12-17")).toBe("2일 전");
    expect(daysAgo("2026-11-30", "2026-12-17")).toBe("17일 전");
    expect(daysAgo(null, "2026-12-17")).toBe("활동 없음");
    expect(agoText(0)).toBe("오늘");
    expect(agoText(9)).toBe("9일 전");
    expect(agoText(null)).toBe("활동 없음");
  });
});

describe("reclaimDay", () => {
  it("prefers the exact change time in KST", () => {
    expect(reclaimDay(removed({ day: "2026-12-14", prev_day: "2026-12-10", changed_at: "2026-12-13T16:30:00Z" }))).toBe(
      "12-14 01:30",
    );
  });

  it("gives the day when the day before was collected", () => {
    expect(reclaimDay(removed({ day: "2026-12-14", prev_day: "2026-12-13" }))).toBe("12-14");
    expect(reclaimDay(removed({ day: "2026-12-01", prev_day: "2026-11-30" }))).toBe("12-01");
  });

  it("gives a 사이 range when days were missed", () => {
    expect(reclaimDay(removed({ day: "2026-12-14", prev_day: "2026-12-10" }))).toBe("12-11 ~ 12-14 사이");
    expect(reclaimDay(removed({ day: "2026-12-02", prev_day: "2026-11-29" }))).toBe("11-30 ~ 12-02 사이");
  });

  it("gives - without a day", () => {
    expect(reclaimDay(removed({}))).toBe("-");
  });
});

describe("reasonKo", () => {
  it("names every reason in Korean and - for none", () => {
    expect(reasonKo("deleted")).toBe("삭제");
    expect(reasonKo("inactive")).toBe("비활성화");
    expect(reasonKo("reactivated")).toBe("다시 활성");
    expect(reasonKo("permission")).toBe("권한 변경");
    expect(reasonKo("unassigned")).toBe("배정 해제");
    expect(reasonKo("declined")).toBe("초대 거절");
    expect(reasonKo("seat_changed")).toBe("계정 종류 변경");
    expect(reasonKo("other")).toBe("기타");
    expect(reasonKo(null)).toBe("-");
  });
});
