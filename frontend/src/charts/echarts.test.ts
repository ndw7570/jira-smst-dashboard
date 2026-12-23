import { describe, expect, it } from "vitest";
import { echarts } from "./echarts";
import { monthlyAccountsOption } from "../pages/activity/barOptions";

describe("echarts registry", () => {
  it("draws the legend of the monthly account chart [f5-16]", () => {
    const box = document.createElement("div");
    const chart = echarts.init(box, null, { renderer: "svg", width: 600, height: 300 });
    chart.setOption(
      monthlyAccountsOption(
        [
          { tool: "jira", months: [{ month: "2026-11", value: 10 }, { month: "2026-12", value: 12 }] },
          { tool: "smartsheet", months: [{ month: "2026-11", value: 4 }, { month: "2026-12", value: 5 }] },
        ],
        "light",
      ),
    );
    const legend = chart.getOption().legend as unknown[] | undefined;
    chart.dispose();
    expect(legend?.length).toBe(1);
  });
});
