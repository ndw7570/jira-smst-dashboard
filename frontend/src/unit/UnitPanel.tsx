import type { TreeNode } from "../api/dashboard";
import { useUnit, type Unit, type UnitPerson } from "../api/unit";
import { useShowAll } from "../components/ShowAll";
import { Table, TableBody, TableCell, TableHead, TableHeaderCell, TableRoot, TableRow } from "../components/ui/Table";
import { agoText, dayKo, daysAgo, fmtNum, mdDot } from "../format";
import { OpenRow } from "./OpenRow";
import {
  CountTable,
  LoadError,
  PanelBody,
  PanelHead,
  PersonName,
  Section,
  SHOWN_PERSONS,
  Skeleton,
  StatCells,
  type PanelBack,
} from "./panelParts";
import type { ContentProps } from "./SidePanel";
import type { PanelTarget, UnitPanelTarget } from "./unitPanelContext";

const KIND_TEXT: Record<string, string> = {
  j: "Jira 스페이스",
  w: "Smartsheet 워크스페이스",
  s: "Smartsheet 시트",
};

function kindText(id: string) {
  const text = KIND_TEXT[id.slice(0, id.indexOf(":"))];
  if (text === undefined) throw new Error(`unknown unit id ${id}`);
  return text;
}

function Stats({ unit }: { unit: Unit }) {
  const cells: [string, string][] = [
    ["참여자", `${fmtNum(unit.people)}명`],
    ["활동 건수", fmtNum(unit.items)],
    ["최근 활동", agoText(unit.last_days)],
  ];
  if (unit.outsiders > 0) cells.push(["목록 밖", `${fmtNum(unit.outsiders)}명`]);
  return <StatCells cells={cells} />;
}

function Persons({ persons, end }: { persons: UnitPerson[]; end: string }) {
  const { visible, controlsId, toggle } = useShowAll(persons, SHOWN_PERSONS);
  if (persons.length === 0) return <p className="text-sm text-ink-3">이 기간에 활동한 사람 없음</p>;
  return (
    <>
      <TableRoot>
        <Table aria-label="참여자">
          <TableHead>
            <TableRow>
              <TableHeaderCell>이름</TableHeaderCell>
              <TableHeaderCell className="text-right">활동 건수</TableHeaderCell>
              <TableHeaderCell>최근 활동</TableHeaderCell>
            </TableRow>
          </TableHead>
          <TableBody id={controlsId}>
            {visible.map((person) => (
              <TableRow key={person.email || person.name}>
                <TableCell>
                  <PersonName name={person.name} email={person.email} />
                </TableCell>
                <TableCell className="num text-right">{fmtNum(person.count)}</TableCell>
                <TableCell>{daysAgo(person.last, end)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableRoot>
      {toggle}
    </>
  );
}

function Sheets({ sheets, onShow }: { sheets: TreeNode[]; onShow: (target: PanelTarget) => void }) {
  return (
    <TableRoot>
      <Table aria-label="시트">
        <TableHead>
          <TableRow>
            <TableHeaderCell>시트</TableHeaderCell>
            <TableHeaderCell className="text-right">참여자</TableHeaderCell>
            <TableHeaderCell className="text-right">활동 건수</TableHeaderCell>
            <TableHeaderCell aria-hidden="true" />
          </TableRow>
        </TableHead>
        <TableBody>
          {sheets.map((sheet) => (
            <OpenRow key={sheet.id} onOpen={() => onShow({ kind: "unit", id: sheet.id, name: sheet.name })}>
              <TableCell>{sheet.name}</TableCell>
              <TableCell className="num text-right">{fmtNum(sheet.people)}명</TableCell>
              <TableCell className="num text-right">{fmtNum(sheet.value)}</TableCell>
            </OpenRow>
          ))}
        </TableBody>
      </Table>
    </TableRoot>
  );
}

function Statuses({ statuses }: { statuses: TreeNode[] }) {
  return (
    <TableRoot>
      <Table aria-label="상태별">
        <TableBody>
          {statuses.map((status) => (
            <TableRow key={status.id}>
              <TableCell>{status.name}</TableCell>
              <TableCell className="num text-right">{fmtNum(status.value)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableRoot>
  );
}

function QuietBody({ unit }: { unit: Unit }) {
  if (unit.last_day === null) return <p className="text-sm text-ink-3">활동 기록 없음</p>;
  return (
    <>
      <p className="num text-sm text-ink-2">
        기간 활동 없음, 마지막 활동 {unit.last_day}({daysAgo(unit.last_day, unit.period.to)})
      </p>
      <Section title="그날 활동한 사람">
        <CountTable label="그날 활동한 사람" persons={unit.last_persons} empty="그날 활동한 사람 없음" />
      </Section>
    </>
  );
}

function dateLines(unit: Unit): string[] {
  const lines: string[] = [];
  if (unit.created) lines.push(`생성 ${unit.created.day}${unit.created.estimated ? " (추정)" : ""}`);
  if (unit.first_activity) {
    lines.push(`${unit.first_activity.day} ${unit.first_activity.before_history ? "이전부터" : "부터"} 사용`);
  }
  return lines;
}

function Dates({ unit }: { unit: Unit }) {
  const lines = dateLines(unit);
  if (lines.length === 0) return null;
  return (
    <ul aria-label="생성과 사용 시작" className="num flex flex-col gap-0.5 text-sm text-ink-2">
      {lines.map((line) => (
        <li key={line}>{line}</li>
      ))}
    </ul>
  );
}

function Body({ unit, onShow }: { unit: Unit; onShow: (target: PanelTarget) => void }) {
  if (unit.items === 0) return <QuietBody unit={unit} />;
  return (
    <>
      <Stats unit={unit} />
      <Section title="참여자">
        <Persons persons={unit.persons} end={unit.period.to} />
      </Section>
      {unit.children.length === 0 ? null : unit.kind === "workspace" ? (
        <Section title="시트">
          <Sheets sheets={unit.children} onShow={onShow} />
        </Section>
      ) : (
        <Section title="상태별">
          <Statuses statuses={unit.children} />
        </Section>
      )}
    </>
  );
}

export function UnitContent({ target, period, titleId, show }: ContentProps<UnitPanelTarget>) {
  const unit = useUnit(target.id, period);
  const data = unit.data;
  const day = target.back;
  const parent = data?.parent;
  let back: PanelBack | null = null;
  if (day) back = { label: `‹ ${dayKo(day.day)}`, onClick: () => show(day) };
  else if (parent) back = { label: `‹ ${parent.name}`, onClick: () => show({ kind: "unit", ...parent }) };
  return (
    <>
      <PanelHead
        titleId={titleId}
        title={data?.name ?? target.name}
        subtitle={`${kindText(target.id)} (${mdDot(period.from)} - ${mdDot(period.to)})`}
        back={back}
      />
      <PanelBody key={target.id}>
        {data ? <Dates unit={data} /> : null}
        {data ? <Body unit={data} onShow={show} /> : null}
        {data === undefined && unit.isError ? (
          <LoadError text="참여자를 불러오지 못했습니다" onRetry={() => void unit.refetch()} />
        ) : null}
        {data === undefined && !unit.isError ? <Skeleton /> : null}
      </PanelBody>
    </>
  );
}
