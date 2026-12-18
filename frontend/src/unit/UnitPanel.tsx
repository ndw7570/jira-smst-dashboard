import { useId, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { QueryPeriod, TreeNode } from "../api/dashboard";
import { useUnit, type Unit, type UnitPerson } from "../api/unit";
import { useShowAll } from "../components/ShowAll";
import { Button } from "../components/ui/Button";
import { Table, TableBody, TableCell, TableHead, TableHeaderCell, TableRoot, TableRow } from "../components/ui/Table";
import { useModalFocus } from "../components/ui/useModalFocus";
import { agoText, daysAgo, fmtNum, mdDot } from "../format";
import { cx } from "../lib/cx";
import { OpenRow } from "./OpenRow";
import type { UnitTarget } from "./unitPanelContext";

const SHOWN_PERSONS = 10;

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

function Skeleton() {
  return (
    <div aria-busy="true" aria-label="불러오는 중" className="space-y-4">
      <div className="grid grid-cols-3 gap-2">
        {[0, 1, 2].map((index) => (
          <div key={index} className="h-14 rounded-lg bg-gray-100 dark:bg-gray-800" />
        ))}
      </div>
      {[0, 1, 2, 3, 4].map((index) => (
        <div key={index} className="h-3 rounded bg-gray-100 dark:bg-gray-800" />
      ))}
    </div>
  );
}

function Stats({ unit }: { unit: Unit }) {
  const cells: [string, string][] = [
    ["참여자", `${fmtNum(unit.people)}명`],
    ["활동 건수", fmtNum(unit.items)],
    ["최근 활동", agoText(unit.last_days)],
  ];
  if (unit.outsiders > 0) cells.push(["목록 밖", `${fmtNum(unit.outsiders)}명`]);
  return (
    <dl className={cx("grid gap-2", cells.length === 4 ? "grid-cols-2 sm:grid-cols-4" : "grid-cols-3")}>
      {cells.map(([label, value]) => (
        <div key={label} className="rounded-lg bg-gray-50 px-3 py-2 dark:bg-gray-800">
          <dt className="text-xs text-gray-500 dark:text-gray-400">{label}</dt>
          <dd className="num text-lg font-semibold">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function Persons({ persons, end }: { persons: UnitPerson[]; end: string }) {
  const { visible, controlsId, toggle } = useShowAll(persons, SHOWN_PERSONS);
  if (persons.length === 0) return <p className="text-sm text-gray-400">이 기간에 활동한 사람 없음</p>;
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
                  {person.name}
                  <span className="ml-1.5 text-xs text-gray-400">{person.email.split("@")[0]}</span>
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

function Sheets({ sheets, onShow }: { sheets: TreeNode[]; onShow: (target: UnitTarget) => void }) {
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
            <OpenRow key={sheet.id} onOpen={() => onShow({ id: sheet.id, name: sheet.name })}>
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

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-5">
      <h3 className="mb-1 text-sm font-medium text-gray-600 dark:text-gray-300">{title}</h3>
      {children}
    </section>
  );
}

function Body({ unit, onShow }: { unit: Unit; onShow: (target: UnitTarget) => void }) {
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

interface UnitPanelProps {
  target: UnitTarget;
  opener: HTMLElement;
  period: QueryPeriod;
  closing: boolean;
  still: boolean;
  onClose: () => void;
  onShow: (target: UnitTarget) => void;
}

export function UnitPanel({ target, opener, period, closing, still, onClose, onShow }: UnitPanelProps) {
  const panelRef = useRef<HTMLElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const unit = useUnit(target.id, period);
  useModalFocus(panelRef, { active: !closing, onEscape: onClose, initial: closeRef, restoreTo: opener });
  const data = unit.data;

  function show(next: UnitTarget) {
    onShow(next);
    closeRef.current?.focus();
  }

  return createPortal(
    <div>
      <div
        data-unit-backdrop
        aria-hidden="true"
        onClick={onClose}
        className={cx(
          "fixed inset-0 z-40 bg-gray-900/30",
          !still && (closing ? "animate-[backdrop-out_150ms_ease-in_forwards]" : "animate-[backdrop-in_150ms_ease-out]"),
        )}
      />
      <aside
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={cx(
          "fixed inset-y-0 right-0 z-50 flex w-[min(560px,100vw)] flex-col border-l shadow-xl",
          "border-gray-200 bg-white text-gray-900 dark:border-gray-800 dark:bg-gray-900 dark:text-gray-50",
          !still && (closing ? "animate-[panel-out_150ms_ease-in_forwards]" : "animate-[panel-in_200ms_ease-out]"),
        )}
      >
        <div className="flex items-start gap-3 border-b border-gray-200 px-4 py-3 dark:border-gray-800">
          <div className="min-w-0 flex-1">
            {data?.parent ? (
              <button
                type="button"
                className="mb-1 text-xs font-semibold text-jira hover:underline"
                onClick={() => data.parent && show(data.parent)}
              >
                ‹ {data.parent.name}
              </button>
            ) : null}
            <h2 id={titleId} className="truncate text-base font-semibold">
              {data?.name ?? target.name}
            </h2>
            <p className="num text-xs text-gray-500 dark:text-gray-400">
              {kindText(target.id)} · {mdDot(period.from)} - {mdDot(period.to)}
            </p>
          </div>
          <Button ref={closeRef} variant="secondary" aria-label="닫기" className="h-8 min-h-8 w-8 px-0" onClick={onClose}>
            ✕
          </Button>
        </div>
        <div key={target.id} className="flex-1 overflow-y-auto px-4 py-4">
          {data ? <Body unit={data} onShow={show} /> : null}
          {data === undefined && unit.isError ? (
            <div role="alert" className="flex flex-wrap items-center gap-3 text-sm">
              참여자를 불러오지 못했습니다
              <Button variant="secondary" onClick={() => void unit.refetch()}>
                다시 시도
              </Button>
            </div>
          ) : null}
          {data === undefined && !unit.isError ? <Skeleton /> : null}
        </div>
      </aside>
    </div>,
    document.body,
  );
}
