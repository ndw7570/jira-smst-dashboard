import type { JiraRisk } from "../api/dashboard";
import { Badge, type BadgeProps } from "../components/ui/Badge";
import { cx, focusRing } from "../lib/cx";

const PRIORITY_VARIANT: Record<string, BadgeProps["variant"]> = { Highest: "error", High: "warning" };

export function TicketLink({ risk }: { risk: JiraRisk }) {
  if (risk.url === null) return <span className="num">{risk.key}</span>;
  return (
    <a
      href={risk.url}
      target="_blank"
      rel="noreferrer"
      className={cx("num font-medium text-jira-3 underline-offset-2 hover:underline", focusRing)}
      onClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => event.stopPropagation()}
    >
      {risk.key}
    </a>
  );
}

export function OverdueDays({ days }: { days: number | null }) {
  if (days === null) return <span className="text-ink-3">-</span>;
  return <span className="num font-semibold text-bad-ink">{days}일</span>;
}

export function PriorityBadge({ priority }: { priority: string | null }) {
  if (priority === null) return <span className="text-ink-3">-</span>;
  return <Badge variant={PRIORITY_VARIANT[priority] ?? "neutral"}>{priority}</Badge>;
}

export function FlagMark({ flagged }: { flagged: boolean }) {
  if (!flagged) return null;
  return (
    <span role="img" aria-label="깃발" title="깃발 표시">
      🚩
    </span>
  );
}
