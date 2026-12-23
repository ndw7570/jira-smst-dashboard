import type { ReactNode } from "react";
import type { JiraRisk } from "../api/dashboard";
import { FlagMark, PriorityBadge, TicketLink } from "./JiraRiskParts";
import { PanelBody, PanelHead } from "./panelParts";
import type { ContentProps } from "./SidePanel";
import type { JiraRiskTarget } from "./unitPanelContext";

function dueText(risk: JiraRisk) {
  if (risk.due === null) return "-";
  return risk.overdue_days === null ? risk.due : `${risk.due} (${risk.overdue_days}일 지남)`;
}

function Fields({ risk }: { risk: JiraRisk }) {
  const fields: [string, ReactNode][] = [
    ["티켓", <TicketLink risk={risk} />],
    ["담당자", risk.assignee || "-"],
    ["기한", dueText(risk)],
    ["우선순위", <PriorityBadge priority={risk.priority} />],
    ["상태", risk.status],
    ["최근 활동", risk.updated],
  ];
  if (risk.flagged) fields.push(["깃발", <FlagMark flagged />]);
  return (
    <ul aria-label="리스크 칸" className="divide-y divide-line text-sm">
      {fields.map(([label, value]) => (
        <li key={label} className="grid grid-cols-[6rem_minmax(0,1fr)] gap-3 py-2">
          <span className="text-ink-3">{label}</span>
          <span className="min-w-0 break-words">{value}</span>
        </li>
      ))}
    </ul>
  );
}

export function JiraRiskContent({ target, titleId }: ContentProps<JiraRiskTarget>) {
  const risk = target.rows[target.index];
  if (risk === undefined) throw new Error(`jira risk row ${target.index} missing`);
  return (
    <>
      <PanelHead titleId={titleId} title={risk.summary || risk.key} subtitle={`Jira 주의 티켓, ${risk.project}`} back={null} />
      <PanelBody key={target.index}>
        <Fields risk={risk} />
      </PanelBody>
    </>
  );
}
