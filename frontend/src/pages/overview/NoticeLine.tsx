import type { Tool } from "../../api/dashboard";
import { TOOL_KEYS, TOOL_NAME, type ToolKey } from "./tools";

interface NoticeLineProps {
  tools: Record<ToolKey, Tool | null>;
  from: string;
}

function noticesOf(tool: ToolKey, data: Tool | null, from: string): string[] {
  if (data === null) return [];
  const name = TOOL_NAME[tool];
  const lines: string[] = [];
  if (data.history_from !== null && data.history_from > from) lines.push(`${name}: ${data.history_from} 이후 활동만`);
  if (data.fill_pending > 0) lines.push(`${name} 활동 채우는 중 · ${data.fill_pending}일 남음 (새로고침으로 확인)`);
  if (data.accounts_note) lines.push(`${name}: ${data.accounts_note}`);
  return lines;
}

export function NoticeLine({ tools, from }: NoticeLineProps) {
  const lines = TOOL_KEYS.flatMap((tool) => noticesOf(tool, tools[tool], from));
  if (lines.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1 rounded-lg bg-gray-100 px-3 py-2 text-xs text-gray-600 dark:bg-gray-800 dark:text-gray-300">
      {lines.map((line) => (
        <p key={line}>{line}</p>
      ))}
    </div>
  );
}
