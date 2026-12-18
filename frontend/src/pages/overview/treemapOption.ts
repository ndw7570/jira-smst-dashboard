import type { TreeNode } from "../../api/dashboard";
import { CHART_COLORS, echarts, type ChartColors, type ChartOption } from "../../charts/echarts";
import { agoText } from "../../format";
import type { Theme } from "../../theme";
import { TOOL_NAME, type ToolKey } from "./tools";

export interface TreemapDatum {
  id: string;
  name: string;
  value: number;
  people: number;
  lastDays: number | null;
  itemStyle: { color: string };
  label: { color: string };
  children: TreemapDatum[];
}

interface Ramp {
  recent: string;
  middle: string;
  old: string;
}

function rampOf(tool: ToolKey, colors: ChartColors): Ramp {
  return tool === "jira"
    ? { recent: colors.jira3, middle: colors.jira, old: colors.jira1 }
    : { recent: colors.ss3, middle: colors.ss, old: colors.ss1 };
}

const RECENT_DAYS = 7;
const MIDDLE_DAYS = 14;

function recencyColor(lastDays: number | null, ramp: Ramp): string {
  if (lastDays !== null && lastDays <= RECENT_DAYS) return ramp.recent;
  if (lastDays !== null && lastDays <= MIDDLE_DAYS) return ramp.middle;
  return ramp.old;
}

const STATUS_STEP: Record<string, keyof Ramp> = {
  new: "old",
  todo: "old",
  indeterminate: "middle",
  prog: "middle",
  hold: "middle",
  done: "recent",
};

function statusColor(id: string, ramp: Ramp, colors: ChartColors): string {
  const step = STATUS_STEP[id.slice(id.lastIndexOf(":") + 1)];
  return step ? ramp[step] : colors.other;
}

const DARK_LABEL = "#111827";
const LIGHT_LABEL = "#ffffff";

function paleFills(theme: Theme, colors: ChartColors) {
  return theme === "light" ? [colors.jira1, colors.ss1, colors.other] : [colors.jira3, colors.ss3];
}

function datumOf(node: TreeNode, ramp: Ramp, colors: ChartColors, pale: string[]): TreemapDatum {
  const isStatus = node.children.length === 0;
  const color = isStatus ? statusColor(node.id, ramp, colors) : recencyColor(node.last_days, ramp);
  return {
    id: node.id,
    name: node.name,
    value: node.value,
    people: node.people,
    lastDays: node.last_days,
    itemStyle: { color },
    label: { color: pale.includes(color) ? DARK_LABEL : LIGHT_LABEL },
    children: node.children.map((child) => datumOf(child, ramp, colors, pale)),
  };
}

interface TooltipParams {
  name: string;
  value: number;
  data?: { people?: number; lastDays?: number | null };
}

export function treemapOption(tool: ToolKey, tree: TreeNode[], theme: Theme): ChartOption {
  const colors = CHART_COLORS[theme];
  const ramp = rampOf(tool, colors);
  const pale = paleFills(theme, colors);
  const unit = tool === "jira" ? "티켓" : "행";
  return {
    tooltip: {
      formatter: (raw: unknown) => {
        const params = raw as TooltipParams;
        const parts = [echarts.format.encodeHTML(params.name), `활동 ${unit} ${params.value}`];
        const people = params.data?.people;
        if (people !== undefined) parts.push(`참여자 ${people}명`);
        const lastDays = params.data?.lastDays;
        if (lastDays !== undefined && lastDays !== null) parts.push(`최근 활동 ${agoText(lastDays)}`);
        return parts.join(" · ");
      },
    },
    series: [
      {
        type: "treemap",
        name: `${TOOL_NAME[tool]} 전체`,
        data: tree.map((node) => datumOf(node, ramp, colors, pale)),
        leafDepth: 1,
        roam: false,
        nodeClick: "zoomToNode",
        left: 0,
        right: 0,
        top: 0,
        bottom: 28,
        breadcrumb: {
          show: true,
          bottom: 0,
          left: 0,
          height: 22,
          itemStyle: { color: colors.grid, borderColor: colors.grid, textStyle: { color: colors.text } },
        },
        label: { show: true, formatter: "{b}\n{c}", fontSize: 12 },
        upperLabel: { show: false },
        itemStyle: { borderColor: colors.surface, borderWidth: 2, gapWidth: 2, borderRadius: 6 },
        levels: [{ itemStyle: { borderWidth: 0, gapWidth: 3 } }, { itemStyle: { gapWidth: 2 } }],
      },
    ],
  };
}
