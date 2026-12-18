import { format, parseISO } from "date-fns";
import { useState, type FormEvent } from "react";
import { DayPicker } from "react-day-picker";
import { ko } from "react-day-picker/locale";
import { Button } from "../components/ui/Button";
import { cx, focusRing } from "../lib/cx";
import { isIsoDay, validRange, type Range } from "./period";

interface RangePickerProps {
  initial: Range;
  today: string;
  maxDays: number;
  onApply: (range: Range) => void;
  onCancel: () => void;
}

const toIso = (date: Date) => format(date, "yyyy-MM-dd");

function pickDay(draft: Range, day: string): Range {
  if (!isIsoDay(draft.from) || isIsoDay(draft.to) || day < draft.from) return { from: day, to: "" };
  return { from: draft.from, to: day };
}

const inputClass = cx(
  "w-32 rounded-md border px-2 py-1.5 font-mono text-sm tabular-nums",
  "border-gray-300 bg-white text-gray-900 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-50",
  focusRing,
);

const calendarClasses = {
  root: "relative text-sm",
  months: "flex",
  month: "space-y-3 p-1",
  month_caption: "flex h-8 items-center justify-center font-medium",
  nav: "absolute inset-x-1 top-1 flex items-center justify-between",
  button_previous: cx("flex size-7 items-center justify-center rounded-sm border border-gray-300 dark:border-gray-700", focusRing),
  button_next: cx("flex size-7 items-center justify-center rounded-sm border border-gray-300 dark:border-gray-700", focusRing),
  chevron: "size-4 fill-gray-600 dark:fill-gray-400",
  month_grid: "w-full border-collapse",
  weekday: "w-9 pb-1 text-center text-xs font-medium text-gray-400 dark:text-gray-500",
  day: "relative p-0 text-center",
  day_button: cx(
    "size-9 rounded-sm text-sm text-gray-900 hover:bg-gray-200 dark:text-gray-50 dark:hover:bg-gray-700",
    "disabled:text-gray-300 disabled:line-through disabled:hover:bg-transparent dark:disabled:text-gray-700",
    focusRing,
  ),
  today: "font-semibold",
  selected: "[&>button]:bg-jira [&>button]:text-white",
  range_middle: "[&>button]:bg-gray-100! [&>button]:text-gray-900! dark:[&>button]:bg-gray-800! dark:[&>button]:text-gray-50!",
  outside: "text-gray-400",
  hidden: "invisible",
};

export function RangePicker({ initial, today, maxDays, onApply, onCancel }: RangePickerProps) {
  const [draft, setDraft] = useState<Range>(initial);
  const complete = draft.from !== "" && draft.to !== "";
  const problem = complete ? validRange(draft.from, draft.to, today, maxDays) : "시작일과 종료일을 고르세요";
  const ready = problem === null;
  const selectedFrom = isIsoDay(draft.from) ? parseISO(draft.from) : undefined;
  const selectedTo = isIsoDay(draft.to) ? parseISO(draft.to) : undefined;

  function submit(event: FormEvent) {
    event.preventDefault();
    if (ready) onApply(draft);
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end gap-2">
        <label className="flex flex-col gap-1 text-xs text-gray-600 dark:text-gray-400">
          시작일
          <input
            className={inputClass}
            value={draft.from}
            placeholder="YYYY-MM-DD"
            inputMode="numeric"
            onFocus={(event) => event.target.select()}
            onChange={(event) => setDraft({ ...draft, from: event.target.value.trim() })}
          />
        </label>
        <span className="pb-2 text-gray-400" aria-hidden="true">
          ~
        </span>
        <label className="flex flex-col gap-1 text-xs text-gray-600 dark:text-gray-400">
          종료일
          <input
            className={inputClass}
            value={draft.to}
            placeholder="YYYY-MM-DD"
            inputMode="numeric"
            onFocus={(event) => event.target.select()}
            onChange={(event) => setDraft({ ...draft, to: event.target.value.trim() })}
          />
        </label>
      </div>
      <DayPicker
        mode="range"
        locale={ko}
        weekStartsOn={1}
        defaultMonth={selectedTo ?? parseISO(today)}
        disabled={{ after: parseISO(today) }}
        selected={selectedFrom ? { from: selectedFrom, to: selectedTo } : undefined}
        onSelect={(_range, picked) => setDraft(pickDay(draft, toIso(picked)))}
        classNames={calendarClasses}
      />
      <p className={cx("text-xs", ready ? "text-gray-500" : "text-gray-700 dark:text-gray-300")} aria-live="polite">
        {problem ?? `최대 ${maxDays}일 · 오늘 이후 날짜는 고를 수 없습니다`}
      </p>
      <div className="flex justify-end gap-2">
        <Button onClick={onCancel}>취소</Button>
        <Button type="submit" variant="primary" disabled={!ready}>
          적용
        </Button>
      </div>
    </form>
  );
}
