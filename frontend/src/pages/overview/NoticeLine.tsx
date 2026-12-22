import type { Dashboard, Tool } from "../../api/dashboard";
import { md, prevTag } from "../../format";
import { addDays } from "../../period/period";
import { TOOL_KEYS, TOOL_NAME, type ToolKey } from "./tools";

interface NoticeLineProps {
  tools: Record<ToolKey, Tool | null>;
  from: string;
  prev: Dashboard["prev"];
  days: number;
}

function prevNotice(tool: ToolKey, prev: Dashboard["prev"], days: number): string[] {
  const covered = prev.covered[tool];
  if (covered === null || covered >= days) return [];
  const name = TOOL_NAME[tool];
  if (covered === 0) return [`${name} ${prevTag(0)}`];
  return [`${name} 비교 ${md(addDays(prev.to, 1 - covered))} ~ ${md(prev.to)} (${covered}일)`];
}

function noticesOf(tool: ToolKey, data: Tool | null, from: string): string[] {
  if (data === null) return [];
  const name = TOOL_NAME[tool];
  const lines: string[] = [];
  if (data.history_from !== null && data.history_from > from) lines.push(`${name}: ${data.history_from} 이후 활동만`);
  if (data.fill_pending > 0) lines.push(`${name} 활동 채우는 중 · ${data.fill_pending}일 남음`);
  if (data.accounts_note) lines.push(`${name}: ${data.accounts_note}`);
  return lines;
}

export function NoticeLine({ tools, from, prev, days }: NoticeLineProps) {
  const lines = TOOL_KEYS.flatMap((tool) => [...noticesOf(tool, tools[tool], from), ...prevNotice(tool, prev, days)]);
  if (lines.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1 rounded-lg bg-surface-2 px-3 py-2 text-xs text-ink-2">
      {lines.map((line) => (
        <p key={line}>{line}</p>
      ))}
    </div>
  );
}
