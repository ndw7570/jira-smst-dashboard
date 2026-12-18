import { describe, expect, it } from "vitest";
import { periodDays, periodLabel, presetRange, todayKst, validRange } from "./period";

describe("period", () => {
  it("takes today as the KST date", () => {
    expect(todayKst(new Date("2026-12-16T15:30:00Z"))).toBe("2026-12-17");
    expect(todayKst(new Date("2026-12-16T14:59:00Z"))).toBe("2026-12-16");
  });

  it("ends the presets today and counts both ends", () => {
    expect(presetRange(30, "2026-12-17")).toEqual({ from: "2026-11-18", to: "2026-12-17" });
    expect(presetRange(7, "2026-12-17")).toEqual({ from: "2026-12-11", to: "2026-12-17" });
    expect(presetRange(30, "2026-03-01")).toEqual({ from: "2026-01-31", to: "2026-03-01" });
  });

  it("counts days with both ends included", () => {
    expect(periodDays("2026-12-01", "2026-12-10")).toBe(10);
    expect(periodDays("2025-12-17", "2026-12-17")).toBe(366);
  });

  it("rejects an end after today", () => {
    expect(validRange("2026-12-10", "2026-12-18", "2026-12-17", 365)).not.toBeNull();
  });

  it("rejects a start after the end", () => {
    expect(validRange("2026-12-10", "2026-12-01", "2026-12-17", 365)).not.toBeNull();
  });

  it("rejects text that is not a date", () => {
    expect(validRange("2026-13-01", "2026-12-10", "2026-12-17", 365)).not.toBeNull();
    expect(validRange("", "2026-12-10", "2026-12-17", 365)).not.toBeNull();
  });

  it("names the maximum length", () => {
    expect(validRange("2025-12-17", "2026-12-17", "2026-12-17", 365)).toContain("최대 365일");
    expect(validRange("2025-12-18", "2026-12-17", "2026-12-17", 365)).toBeNull();
  });

  it("accepts a normal range", () => {
    expect(validRange("2026-12-01", "2026-12-10", "2026-12-17", 365)).toBeNull();
  });

  it("labels a range as MM.DD - MM.DD", () => {
    expect(periodLabel("2026-12-01", "2026-12-10")).toBe("12.01 - 12.10");
  });
});
