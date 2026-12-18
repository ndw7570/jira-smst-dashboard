import type { ReactNode } from "react";
import type { CountedPerson } from "../api/unit";
import { useShowAll } from "../components/ShowAll";
import { Button } from "../components/ui/Button";
import { Table, TableBody, TableCell, TableHead, TableHeaderCell, TableRoot, TableRow } from "../components/ui/Table";
import { fmtNum } from "../format";
import { cx } from "../lib/cx";

export const SHOWN_PERSONS = 10;

export interface PanelBack {
  label: string;
  onClick: () => void;
}

interface PanelHeadProps {
  titleId: string;
  title: string;
  subtitle: string;
  back: PanelBack | null;
}

export function PanelHead({ titleId, title, subtitle, back }: PanelHeadProps) {
  return (
    <div className="border-b border-gray-200 px-4 py-3 pr-14 dark:border-gray-800">
      {back ? (
        <button type="button" className="mb-1 text-xs font-semibold text-jira hover:underline" onClick={back.onClick}>
          {back.label}
        </button>
      ) : null}
      <h2 id={titleId} className="truncate text-base font-semibold">
        {title}
      </h2>
      <p className="num text-xs text-gray-500 dark:text-gray-400">{subtitle}</p>
    </div>
  );
}

export function PanelBody({ children }: { children: ReactNode }) {
  return <div className="flex-1 overflow-y-auto px-4 py-4">{children}</div>;
}

export function Skeleton() {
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

export function LoadError({ text, onRetry }: { text: string; onRetry: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap items-center gap-3 text-sm">
      {text}
      <Button variant="secondary" onClick={onRetry}>
        다시 시도
      </Button>
    </div>
  );
}

export function StatCells({ cells }: { cells: [string, string][] }) {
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

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-5">
      <h3 className="mb-1 text-sm font-medium text-gray-600 dark:text-gray-300">{title}</h3>
      {children}
    </section>
  );
}

export function PersonName({ name, email }: { name: string; email: string }) {
  return (
    <>
      {name}
      <span className="ml-1.5 text-xs text-gray-400">{email.split("@")[0]}</span>
    </>
  );
}

export function CountTable({ label, persons, empty }: { label: string; persons: CountedPerson[]; empty: string }) {
  const { visible, controlsId, toggle } = useShowAll(persons, SHOWN_PERSONS);
  if (persons.length === 0) return <p className="text-sm text-gray-400">{empty}</p>;
  return (
    <>
      <TableRoot>
        <Table aria-label={label}>
          <TableHead>
            <TableRow>
              <TableHeaderCell>이름</TableHeaderCell>
              <TableHeaderCell className="text-right">활동 건수</TableHeaderCell>
            </TableRow>
          </TableHead>
          <TableBody id={controlsId}>
            {visible.map((person) => (
              <TableRow key={person.email || person.name}>
                <TableCell>
                  <PersonName name={person.name} email={person.email} />
                </TableCell>
                <TableCell className="num text-right">{fmtNum(person.count)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableRoot>
      {toggle}
    </>
  );
}
