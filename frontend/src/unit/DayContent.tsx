import { useDay, type Day, type DayUnit } from "../api/day";
import { Table, TableBody, TableCell, TableHead, TableHeaderCell, TableRoot, TableRow } from "../components/ui/Table";
import { dayKo, fmtNum, mdDot, weekdayKo } from "../format";
import { TOOL_NAME } from "../pages/overview/tools";
import { OpenRow } from "./OpenRow";
import { CountTable, LoadError, PanelBody, PanelHead, Section, Skeleton, StatCells } from "./panelParts";
import type { ContentProps } from "./SidePanel";
import type { DayTarget, PanelTarget } from "./unitPanelContext";

const UNIT_WORD = { jira: "스페이스", smartsheet: "시트" } as const;

interface UnitsProps {
  target: DayTarget;
  units: DayUnit[];
  onShow: (target: PanelTarget) => void;
}

function Units({ target, units, onShow }: UnitsProps) {
  const word = UNIT_WORD[target.tool];
  return (
    <TableRoot>
      <Table aria-label={word}>
        <TableHead>
          <TableRow>
            <TableHeaderCell>{word}</TableHeaderCell>
            <TableHeaderCell className="text-right">참여자</TableHeaderCell>
            <TableHeaderCell className="text-right">활동 건수</TableHeaderCell>
            <TableHeaderCell aria-hidden="true" />
          </TableRow>
        </TableHead>
        <TableBody>
          {units.map((unit) => (
            <OpenRow key={unit.id} onOpen={() => onShow({ kind: "unit", id: unit.id, name: unit.name, back: target })}>
              <TableCell>{unit.name}</TableCell>
              <TableCell className="num text-right">{fmtNum(unit.people)}명</TableCell>
              <TableCell className="num text-right">{fmtNum(unit.value)}</TableCell>
            </OpenRow>
          ))}
        </TableBody>
      </Table>
    </TableRoot>
  );
}

function Body({ target, day, onShow }: { target: DayTarget; day: Day; onShow: (target: PanelTarget) => void }) {
  if (day.items === 0) return <p className="text-sm text-gray-500 dark:text-gray-400">이날 활동 없음</p>;
  const cells: [string, string][] = [
    ["활동 건수", fmtNum(day.items)],
    ["활동한 사람", `${fmtNum(day.people)}명`],
  ];
  if (day.outsiders > 0) cells.push(["목록 밖", `${fmtNum(day.outsiders)}명`]);
  return (
    <>
      <StatCells cells={cells} />
      <Section title="사람">
        <CountTable label="사람" persons={day.persons} empty="이날 활동한 사람 없음" />
      </Section>
      <Section title={UNIT_WORD[target.tool]}>
        <Units target={target} units={day.units} onShow={onShow} />
      </Section>
    </>
  );
}

export function DayContent({ target, period, titleId, show }: ContentProps<DayTarget>) {
  const day = useDay(target.tool, target.day);
  const data = day.data;
  return (
    <>
      <PanelHead
        titleId={titleId}
        title={`${dayKo(target.day)} (${weekdayKo(target.day)}) ${TOOL_NAME[target.tool]} 활동`}
        subtitle={`조회 기간 ${mdDot(period.from)} - ${mdDot(period.to)} 중 하루`}
        back={null}
      />
      <PanelBody key={`${target.tool}:${target.day}`}>
        {data ? <Body target={target} day={data} onShow={show} /> : null}
        {data === undefined && day.isError ? (
          <LoadError text="하루 활동을 불러오지 못했습니다" onRetry={() => void day.refetch()} />
        ) : null}
        {data === undefined && !day.isError ? <Skeleton /> : null}
      </PanelBody>
    </>
  );
}
