import type { Dashboard, Tool, TreeNode, UnitOwner } from "../api/dashboard";

const MASK_DOT = "○";
const MASK_OTHER = "***";
const SHORT_WORD = 3;
const MAX_DOTS = 2;
const NO_NAME = "이름 없음";
const NAME_TAG = /^([^/([]*)([\s\S]*)$/u;
const LETTER = /^\p{L}$/u;

const isLetter = (char: string | undefined) => char !== undefined && LETTER.test(char);

function maskWord(text: string): string {
  const chars = Array.from(text);
  const first = chars[0];
  const last = chars[chars.length - 1];
  const tail = chars.length > 2 && isLetter(last) ? last : "";
  if (first.toUpperCase() === first.toLowerCase()) {
    const count = Array.from(text.replace(/\s+/gu, "")).length;
    return first + MASK_DOT.repeat(Math.min(MAX_DOTS, Math.max(1, count - 2))) + tail;
  }
  const second = chars.length > 1 && isLetter(chars[1]) ? chars[1] : "";
  if (!second || chars.length <= SHORT_WORD) return first.toUpperCase() + MASK_OTHER;
  return (first + second).toUpperCase() + MASK_OTHER + tail;
}

export function maskName(name: string | null | undefined): string {
  const match = NAME_TAG.exec((name ?? "").trim());
  if (match === null) throw new Error(`name tag pattern did not match: ${name}`);
  const text = match[1].trim();
  if (!text || !isLetter(Array.from(text)[0])) return NO_NAME;
  return maskWord(text) + match[2];
}

const maskPerson = <T extends { name: string; email: string }>(item: T): T => ({ ...item, name: maskName(item.name), email: "" });

const maskActor = <T extends { actor?: string | null }>(item: T): T => (item.actor ? { ...item, actor: maskName(item.actor) } : item);

const maskOwner = <T extends { owner?: UnitOwner | null }>(item: T): T =>
  item.owner ? { ...item, owner: { name: maskName(item.owner.name), email: "" } } : item;

const maskNode = (node: TreeNode): TreeNode => maskOwner({ ...node, children: node.children.map(maskNode) });

function maskTool(tool: Tool | null): Tool | null {
  if (tool === null) return null;
  const { reclaim } = tool;
  return {
    ...tool,
    tree: tool.tree.map(maskNode),
    quiet: tool.quiet.map(maskOwner),
    reclaim: { ...reclaim, reclaimed_list: reclaim.reclaimed_list.map((item) => maskActor(maskPerson(item))), new_list: reclaim.new_list.map(maskPerson) },
  };
}

export function maskDashboard(data: Dashboard): Dashboard {
  return {
    ...data,
    persons: data.persons.map(maskPerson),
    tools: { jira: maskTool(data.tools.jira), smartsheet: maskTool(data.tools.smartsheet) },
    risk: data.risk === null ? null : data.risk.map((row) => ({ ...row, as: row.as ? maskName(row.as) : "" })),
    risk_jira:
      data.risk_jira === null
        ? null
        : data.risk_jira.map((row) => ({ ...row, assignee: row.assignee ? maskName(row.assignee) : "" })),
  };
}
