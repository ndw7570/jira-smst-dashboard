import type { DayValue, Person, Tool, TreeNode } from "../../api/dashboard";
import { pctHalfUp } from "../../format";
import { periodDays } from "../../period/period";
import { TOOL_KEYS, type ToolKey } from "./tools";

export type Tools = Record<ToolKey, Tool | null>;

export function divHalfUp(part: number, whole: number): number {
  if (whole === 0) return 0;
  return Math.floor((part * 2 + whole) / (whole * 2));
}

export interface Totals {
  accounts: number;
  used: number;
  unused: number;
  items: number;
  rate: number;
  perPerson: number;
}

export function totalsOf(tools: Tools): Totals {
  const present = TOOL_KEYS.map((tool) => tools[tool]).filter((tool): tool is Tool => tool !== null);
  const sum = (pick: (tool: Tool) => number) => present.reduce((total, tool) => total + pick(tool), 0);
  const accounts = sum((tool) => tool.accounts);
  const used = sum((tool) => tool.used);
  const items = sum((tool) => tool.items);
  const accountItems = sum((tool) => tool.account_items);
  return {
    accounts,
    used,
    unused: sum((tool) => tool.unused),
    items,
    rate: pctHalfUp(used, accounts),
    perPerson: divHalfUp(accountItems, used),
  };
}

export function combinedDaily(tools: Tools): DayValue[] {
  const days = tools.jira?.daily ?? tools.smartsheet?.daily ?? [];
  return days.map((item, index) => ({
    day: item.day,
    value: (tools.jira?.daily[index]?.value ?? 0) + (tools.smartsheet?.daily[index]?.value ?? 0),
  }));
}

export type CrossKey = "both" | "jira" | "smartsheet" | "none";

export function crossCounts(persons: Person[]): Record<CrossKey, number> {
  const counts: Record<CrossKey, number> = { both: 0, jira: 0, smartsheet: 0, none: 0 };
  persons.forEach((person) => {
    const jira = person.j?.used === true;
    const smartsheet = person.s?.used === true;
    counts[jira && smartsheet ? "both" : jira ? "jira" : smartsheet ? "smartsheet" : "none"] += 1;
  });
  return counts;
}

export interface Concentration {
  values: number[];
  total: number;
  top80: number;
}

export function concentration(persons: Person[]): Concentration {
  const values = persons
    .map((person) => (person.j?.count ?? 0) + (person.s?.count ?? 0))
    .filter((value) => value > 0)
    .sort((a, b) => b - a);
  const total = values.reduce((sum, value) => sum + value, 0);
  let running = 0;
  const reach = values.findIndex((value) => {
    running += value;
    return running * 5 >= total * 4;
  });
  return { values, total, top80: reach + 1 };
}

export const IDLE_LABELS = ["1~30일", "31~60", "61~90", "90일+", "기록 전"];

export function historyStart(tools: Tools): string | null {
  const starts = TOOL_KEYS.map((tool) => tools[tool]?.history_from ?? null).filter((day): day is string => day !== null);
  return starts.length ? starts.sort()[0] : null;
}

function lastOf(person: Person): string | null {
  const lasts = [person.j?.last, person.s?.last].filter((day): day is string => typeof day === "string");
  return lasts.length ? lasts.sort()[lasts.length - 1] : null;
}

export function idleSpans(persons: Person[], today: string, historyFrom: string | null): number[] {
  const counts = [0, 0, 0, 0, 0];
  persons
    .filter((person) => person.j?.used !== true && person.s?.used !== true)
    .forEach((person) => {
      const last = lastOf(person);
      if (last === null || (historyFrom !== null && last < historyFrom)) {
        counts[4] += 1;
        return;
      }
      const days = periodDays(last, today) - 1;
      counts[days <= 30 ? 0 : days <= 60 ? 1 : days <= 90 ? 2 : 3] += 1;
    });
  return counts;
}

export const WEEKDAY_LABELS = ["월", "화", "수", "목", "금", "토", "일"];

export function weekdaySums(daily: DayValue[] | undefined): number[] {
  const sums = [0, 0, 0, 0, 0, 0, 0];
  (daily ?? []).forEach((item) => {
    sums[(new Date(`${item.day}T00:00:00Z`).getUTCDay() + 6) % 7] += item.value;
  });
  return sums;
}

export function projectNodes(tool: ToolKey, tree: TreeNode[]): TreeNode[] {
  if (tool === "jira") return tree;
  return tree
    .flatMap((workspace) => workspace.children)
    .sort((a, b) => b.value - a.value || a.name.localeCompare(b.name));
}

const STATE_ORDER: Record<ToolKey, string[]> = {
  jira: ["new", "indeterminate", "done", "other"],
  smartsheet: ["todo", "prog", "done", "hold", "other"],
};

export function stateKey(node: TreeNode): string {
  return node.id.slice(node.id.lastIndexOf(":") + 1);
}

export function orderedStates(tool: ToolKey, node: TreeNode): TreeNode[] {
  const rank = (child: TreeNode) => {
    const index = STATE_ORDER[tool].indexOf(stateKey(child));
    return index === -1 ? STATE_ORDER[tool].length : index;
  };
  return [...node.children].sort((a, b) => rank(a) - rank(b));
}
