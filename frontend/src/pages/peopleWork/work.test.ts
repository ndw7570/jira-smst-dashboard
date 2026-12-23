import { describe, expect, it } from "vitest";
import { perActiveDay, periodPhrase, rateText, sparkOf } from "./work";

describe("people work helpers [f8-8]", () => {
  it("keeps 60 days as days and sums 61 days into weeks with a short last week", () => {
    expect(sparkOf(Array(60).fill(1))).toEqual({ weekly: false, bars: Array(60).fill(1) });
    const weeks = sparkOf(Array(61).fill(1));
    expect(weeks.weekly).toBe(true);
    expect(weeks.bars).toEqual([7, 7, 7, 7, 7, 7, 7, 7, 5]);
  });

  it("writes the period as 최근 n일 for a preset and as dates otherwise", () => {
    expect(periodPhrase("2026-11-25", "2026-12-24", 30)).toBe("최근 30일");
    expect(periodPhrase("2026-12-01", "2026-12-10", null)).toBe("12.01 - 12.10");
  });

  it("shows - for a null rate and one decimal for the active day average", () => {
    expect(rateText(null)).toBe("-");
    expect(rateText(0)).toBe("0%");
    expect(perActiveDay(10, 3)).toBe("3.3");
    expect(perActiveDay(0, 0)).toBe("0");
  });
});
