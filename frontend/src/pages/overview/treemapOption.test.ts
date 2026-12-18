import { describe, expect, it } from "vitest";
import type { TreeNode } from "../../api/dashboard";
import { CHART_COLORS } from "../../charts/echarts";
import { treemapOption, type TreemapDatum } from "./treemapOption";

const light = CHART_COLORS.light;

const leaf = (id: string, name: string, value: number): TreeNode => ({ id, name, value, people: 1, last_days: null, children: [] });

const jiraTree: TreeNode[] = [
  { id: "j:1", name: "가", value: 9, people: 3, last_days: 0, children: [leaf("j:1:new", "할 일", 3), leaf("j:1:done", "완료", 6)] },
  { id: "j:2", name: "나", value: 8, people: 2, last_days: 7, children: [leaf("j:2:indeterminate", "진행 중", 8)] },
  { id: "j:3", name: "다", value: 7, people: 2, last_days: 8, children: [leaf("j:3:other", "기타", 7)] },
  { id: "j:4", name: "<b>라</b>", value: 6, people: 1, last_days: 14, children: [leaf("j:4:done", "완료", 6)] },
  { id: "j:5", name: "마", value: 5, people: 1, last_days: 15, children: [leaf("j:5:done", "완료", 5)] },
];

const ssTree: TreeNode[] = [
  {
    id: "w:1",
    name: "워크스페이스 가",
    value: 5,
    people: 2,
    last_days: 2,
    children: [
      {
        id: "s:1",
        name: "시트 가",
        value: 5,
        people: 2,
        last_days: 20,
        children: [leaf("s:1:todo", "할 일", 1), leaf("s:1:prog", "진행", 1), leaf("s:1:done", "완료", 1), leaf("s:1:hold", "보류", 1), leaf("s:1:other", "기타", 1)],
      },
    ],
  },
];

function seriesOf(option: ReturnType<typeof treemapOption>) {
  const series = option.series;
  if (!Array.isArray(series) || series.length !== 1) throw new Error("one series expected");
  return series[0] as {
    type: string;
    name: string;
    leafDepth: number;
    nodeClick: string;
    breadcrumb: { show: boolean };
    data: TreemapDatum[];
  };
}

describe("treemapOption", () => {
  it("opens one level, zooms on click and shows the breadcrumb", () => {
    const series = seriesOf(treemapOption("jira", jiraTree, "light"));
    expect(series.type).toBe("treemap");
    expect(series.leafDepth).toBe(1);
    expect(series.nodeClick).toBe("zoomToNode");
    expect(series.breadcrumb.show).toBe(true);
    expect(series.name).toBe("Jira 전체");
  });

  it("colours units by last_days: 0~7 dark, 8~14 tool, 15+ light", () => {
    const colors = seriesOf(treemapOption("jira", jiraTree, "light")).data.map((node) => node.itemStyle.color);
    expect(colors).toEqual([light.jira3, light.jira3, light.jira, light.jira, light.jira1]);
    const sheets = seriesOf(treemapOption("smartsheet", ssTree, "light")).data;
    expect(sheets[0].itemStyle.color).toBe(light.ss3);
    expect(sheets[0].children[0].itemStyle.color).toBe(light.ss1);
  });

  it("colours status nodes with the tool ramp and other in gray", () => {
    const jira = seriesOf(treemapOption("jira", jiraTree, "light")).data;
    expect(jira[0].children.map((node) => node.itemStyle.color)).toEqual([light.jira1, light.jira3]);
    expect(jira[1].children[0].itemStyle.color).toBe(light.jira);
    expect(jira[2].children[0].itemStyle.color).toBe(light.other);
    const statuses = seriesOf(treemapOption("smartsheet", ssTree, "light")).data[0].children[0].children;
    expect(statuses.map((node) => node.itemStyle.color)).toEqual([light.ss1, light.ss, light.ss3, light.ss, light.other]);
  });

  it("keeps server values and uses the dark colours in the dark theme", () => {
    const dark = CHART_COLORS.dark;
    const data = seriesOf(treemapOption("jira", jiraTree, "dark")).data;
    expect(data.map((node) => node.value)).toEqual([9, 8, 7, 6, 5]);
    expect(data[0].itemStyle.color).toBe(dark.jira3);
    expect(data[4].itemStyle.color).toBe(dark.jira1);
  });

  it("writes the tooltip as name · 활동 티켓 n · 참여자 n명 · 최근 활동 and escapes names", () => {
    const option = treemapOption("jira", jiraTree, "light");
    const tooltip = option.tooltip as { formatter: (params: unknown) => string };
    const data = seriesOf(option).data;
    expect(tooltip.formatter({ name: data[0].name, value: 9, data: data[0] })).toBe("가 · 활동 티켓 9 · 참여자 3명 · 최근 활동 오늘");
    expect(tooltip.formatter({ name: data[3].name, value: 6, data: data[3] })).toBe(
      "&lt;b&gt;라&lt;/b&gt; · 활동 티켓 6 · 참여자 1명 · 최근 활동 14일 전",
    );
    expect(tooltip.formatter({ name: "완료", value: 6, data: data[0].children[1] })).toBe("완료 · 활동 티켓 6 · 참여자 1명");
    const ssTooltip = treemapOption("smartsheet", ssTree, "light").tooltip as { formatter: (params: unknown) => string };
    expect(ssTooltip.formatter({ name: "시트 가", value: 5, data: { people: 2, lastDays: 20 } })).toBe(
      "시트 가 · 활동 행 5 · 참여자 2명 · 최근 활동 20일 전",
    );
  });
});
