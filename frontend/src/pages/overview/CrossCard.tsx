import { useNavigate, useSearchParams } from "react-router-dom";
import type { Person } from "../../api/dashboard";
import { Card } from "../../components/ui/Card";
import { fmtNum } from "../../format";
import { cx, focusRing } from "../../lib/cx";
import { periodSearch } from "../../period/usePeriod";
import { crossCounts, type CrossKey } from "./overviewMath";

const CELLS: { key: CrossKey; label: string; tone: string; filter: Record<string, string> }[] = [
  { key: "both", label: "둘 다 사용", tone: "bg-green-100 dark:bg-green-400/15", filter: { f: "used" } },
  { key: "jira", label: "Jira만", tone: "bg-blue-100 dark:bg-blue-400/15", filter: { f: "used", tool: "j" } },
  { key: "smartsheet", label: "Smartsheet만", tone: "bg-orange-100 dark:bg-orange-400/15", filter: { f: "used", tool: "s" } },
  { key: "none", label: "둘 다 미사용 → 1순위 검토", tone: "bg-red-100 dark:bg-red-400/15", filter: { f: "idle" } },
];

export function usePeopleLink() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  return (filter: Record<string, string>) => {
    const search = new URLSearchParams(periodSearch(params));
    Object.entries(filter).forEach(([key, value]) => search.set(key, value));
    navigate({ pathname: "/people", search: `?${search.toString()}` });
  };
}

const headClass = "flex items-end justify-center pb-1 text-center text-xs text-gray-500 dark:text-gray-400";
const sideClass = "flex items-center justify-end pr-2 text-right text-xs text-gray-500 dark:text-gray-400";

export function CrossCard({ persons }: { persons: Person[] }) {
  const counts = crossCounts(persons);
  const toPeople = usePeopleLink();
  const cell = (index: number) => {
    const item = CELLS[index];
    return (
      <button
        key={item.key}
        type="button"
        onClick={() => toPeople(item.filter)}
        className={cx(
          "flex min-h-24 cursor-pointer flex-col items-center justify-center rounded-lg text-gray-900 hover:brightness-95 dark:text-gray-50",
          item.tone,
          focusRing,
        )}
      >
        <b className="num text-3xl leading-none font-bold">{fmtNum(counts[item.key])}</b>
        <span className="mt-1 text-xs text-gray-600 dark:text-gray-300">{item.label}</span>
      </button>
    );
  };
  return (
    <Card role="region" aria-label="두 도구 교차" className="flex flex-col p-4">
      <div className="mb-2 flex items-center gap-2">
        <h3 className="font-semibold">두 도구 교차</h3>
        <span className="ml-auto text-xs text-gray-500 dark:text-gray-400">사람 {fmtNum(persons.length)}명</span>
      </div>
      <div className="grid flex-1 grid-cols-[5.5rem_1fr_1fr] grid-rows-[auto_1fr_1fr] gap-1.5">
        <span />
        <span className={headClass}>Smartsheet 사용</span>
        <span className={headClass}>Smartsheet 미사용 · 없음</span>
        <span className={sideClass}>Jira 사용</span>
        {cell(0)}
        {cell(1)}
        <span className={sideClass}>Jira 미사용 · 없음</span>
        {cell(2)}
        {cell(3)}
      </div>
      <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">칸의 수 = 사람 수. 오른쪽 아래가 회수 검토 1순위</p>
    </Card>
  );
}
