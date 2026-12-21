import { useContext } from "react";
import type { ReclaimTotal } from "../../api/dashboard";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { fmtNum } from "../../format";
import { cx } from "../../lib/cx";
import { ForcedTheme } from "../../theme";
import type { Tools } from "./overviewMath";
import { ToolDot } from "./ToolDot";
import { RECLAIM_DETAIL_ID, TOOL_KEYS, TOOL_NAME, type ToolKey } from "./tools";

interface ReclaimCardProps {
  total: ReclaimTotal;
  tools: Tools;
  days: number;
}

const NUMBERS: { key: keyof ReclaimTotal; label: string; swatch: string | null }[] = [
  { key: "target", label: "회수 대상", swatch: null },
  { key: "reclaimed", label: "회수", swatch: "bg-act" },
  { key: "new", label: "신규", swatch: "bg-jira" },
  { key: "remaining", label: "남은 대상", swatch: "bg-idle" },
];

function CompareRow({ tool, before, now, max }: { tool: ToolKey; before: number | null; now: number; max: number }) {
  const width = (value: number | null) => `${value === null || max === 0 ? 0 : (value / max) * 100}%`;
  const color = tool === "jira" ? "bg-jira" : "bg-ss";
  return (
    <div className="my-2 grid grid-cols-[6.5rem_minmax(0,1fr)_4.5rem] items-center gap-2 text-sm">
      <span className="flex items-center gap-1.5">
        <ToolDot tool={tool} />
        {TOOL_NAME[tool]}
      </span>
      <div aria-hidden="true" className="flex flex-col gap-1">
        <div className="h-3 rounded bg-surface-2">
          <i className={cx("block h-3 rounded opacity-45", color)} style={{ width: width(before) }} />
        </div>
        <div className="h-3 rounded bg-surface-2">
          <i className={cx("block h-3 rounded", color)} style={{ width: width(now) }} />
        </div>
      </div>
      <b className="num text-right">
        {fmtNum(before)} → {fmtNum(now)}
      </b>
    </div>
  );
}

function scrollToDetail() {
  const detail = document.getElementById(RECLAIM_DETAIL_ID);
  if (detail === null) throw new Error("reclaim detail is missing");
  detail.scrollIntoView({ behavior: "smooth" });
}

export function ReclaimCard({ total, tools, days }: ReclaimCardProps) {
  const printing = useContext(ForcedTheme) !== null;
  const notes = TOOL_KEYS.flatMap((tool) => {
    const note = tools[tool]?.reclaim.note;
    return note ? [`${TOOL_NAME[tool]}: ${note}`] : [];
  });
  const rows = TOOL_KEYS.flatMap((tool) => {
    const data = tools[tool];
    return data ? [{ tool, before: data.reclaim.target, now: data.unused }] : [];
  });
  const max = Math.max(0, ...rows.flatMap((row) => [row.before ?? 0, row.now]));
  return (
    <Card role="region" aria-label="계정 회수" className="p-4">
      <div className="mb-2 flex items-center gap-2">
        <h3 className="font-semibold">계정 회수</h3>
        <span className="ml-auto text-xs text-ink-3">
          직전 {days}일 → 최근 {days}일
        </span>
      </div>
      <div className="flex flex-wrap gap-x-5 gap-y-2">
        {NUMBERS.map((item) => (
          <div key={item.key}>
            <div className="text-xs text-ink-3">{item.label}</div>
            <div className="flex items-center gap-1.5">
              {item.swatch === null ? null : (
                <i aria-hidden="true" className={cx("block size-2.5 rounded-sm", item.swatch)} />
              )}
              <b className={cx("num text-2xl", total[item.key] === null ? "text-ink-3" : "text-ink")}>
                {fmtNum(total[item.key])}
              </b>
            </div>
          </div>
        ))}
      </div>
      {notes.map((note) => (
        <p key={note} className="mt-1 text-xs text-ink-3">
          {note}
        </p>
      ))}
      <p className="mt-3 text-xs text-ink-3">미사용 수 · 연한 색 직전, 진한 색 최근</p>
      {rows.map((row) => (
        <CompareRow key={row.tool} tool={row.tool} before={row.before} now={row.now} max={max} />
      ))}
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-xs text-ink-3">회수 = 회수 대상 중 지금 계정 목록에 없는 계정</p>
        {printing ? null : (
          <Button
            variant="ghost"
            className="ml-auto"
            onClick={scrollToDetail}
          >
            전체 보기
          </Button>
        )}
      </div>
    </Card>
  );
}
