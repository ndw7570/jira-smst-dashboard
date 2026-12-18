import type { ReactNode } from "react";
import type { Risk } from "../api/dashboard";
import { Badge } from "../components/ui/Badge";
import { Table, TableBody, TableCell, TableHead, TableHeaderCell, TableRoot, TableRow } from "../components/ui/Table";
import { daysAgo } from "../format";
import { OpenRow } from "./OpenRow";
import { PanelBody, PanelHead, Section } from "./panelParts";
import type { ContentProps } from "./SidePanel";
import type { PanelTarget, RiskTarget } from "./unitPanelContext";

const orDash = (text: string) => text || "-";

function Fields({ risk, today }: { risk: Risk; today: string }) {
  const fields: [string, ReactNode][] = [
    ["R/O", <Badge>{orDash(risk.ro)}</Badge>],
    ["상태", orDash(risk.st)],
    ["담당", orDash(risk.as)],
    ["마지막 수정", risk.m === null ? "-" : `${risk.m} · ${daysAgo(risk.m, today)}`],
    ["설명", <span className="whitespace-pre-wrap">{orDash(risk.desc)}</span>],
  ];
  return (
    <ul aria-label="리스크 칸" className="divide-y divide-gray-100 text-sm dark:divide-gray-800">
      {fields.map(([label, value]) => (
        <li key={label} className="grid grid-cols-[6rem_minmax(0,1fr)] gap-3 py-2">
          <span className="text-gray-500 dark:text-gray-400">{label}</span>
          <span className="min-w-0 break-words">{value}</span>
        </li>
      ))}
    </ul>
  );
}

function SameSheet({ target, onShow }: { target: RiskTarget; onShow: (target: PanelTarget) => void }) {
  const sheet = target.rows[target.index].sh;
  const others = target.rows
    .map((risk, index) => ({ risk, index }))
    .filter(({ risk, index }) => index !== target.index && risk.sh === sheet);
  if (others.length === 0) return null;
  const title = `같은 시트 리스크 ${others.length}건`;
  return (
    <Section title={title}>
      <TableRoot>
        <Table aria-label={title}>
          <TableHead>
            <TableRow>
              <TableHeaderCell>작업</TableHeaderCell>
              <TableHeaderCell>R/O</TableHeaderCell>
              <TableHeaderCell>상태</TableHeaderCell>
              <TableHeaderCell aria-hidden="true" />
            </TableRow>
          </TableHead>
          <TableBody>
            {others.map(({ risk, index }) => (
              <OpenRow key={index} onOpen={() => onShow({ ...target, index })}>
                <TableCell className="max-w-56 truncate">{orDash(risk.t)}</TableCell>
                <TableCell>
                  <Badge>{orDash(risk.ro)}</Badge>
                </TableCell>
                <TableCell>{orDash(risk.st)}</TableCell>
              </OpenRow>
            ))}
          </TableBody>
        </Table>
      </TableRoot>
    </Section>
  );
}

export function RiskContent({ target, titleId, show }: ContentProps<RiskTarget>) {
  const risk = target.rows[target.index];
  if (risk === undefined) throw new Error(`risk row ${target.index} missing`);
  return (
    <>
      <PanelHead titleId={titleId} title={orDash(risk.t)} subtitle={`Smartsheet 리스크 · ${risk.sh}`} back={null} />
      <PanelBody key={target.index}>
        <Fields risk={risk} today={target.today} />
        <SameSheet target={target} onShow={show} />
      </PanelBody>
    </>
  );
}
