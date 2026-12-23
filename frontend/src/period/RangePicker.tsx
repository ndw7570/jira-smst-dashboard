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
  "border-line-strong bg-surface text-ink",
  focusRing,
);

const calendarClasses = {
  root: "relative text-sm",
  months: "flex",
  month: "space-y-3 p-1",
  month_caption: "flex h-8 items-center justify-center font-medium",
  nav: "absolute inset-x-1 top-1 flex items-center justify-between",
  button_previous: cx("flex size-7 items-center justify-center rounded-sm border border-line-strong", focusRing),
  button_next: cx("flex size-7 items-center justify-center rounded-sm border border-line-strong", focusRing),
  chevron: "size-4 fill-ink-2",
  month_grid: "w-full border-collapse",
  weekday: "w-9 pb-1 text-center text-xs font-medium text-ink-3",
  day: "relative p-0 text-center",
  day_button: cx(
    "size-9 rounded-sm text-sm text-ink hover:bg-surface-2",
    "disabled:text-ink-3 disabled:line-through disabled:hover:bg-transparent",
    focusRing,
  ),
  today: "font-semibold",
  selected: "[&>button]:bg-accent [&>button]:text-on-accent",
  range_middle: "[&>button]:bg-surface-2! [&>button]:text-ink!",
  outside: "text-ink-3",
  hidden: "invisible",
};

export function RangePicker({ initial, today, maxDays, onApply, onCancel }: RangePickerProps) {
  const [draft, setDraft] = useState<Range>(initial);
  const complete = draft.from !== "" && draft.to !== "";
  const problem = complete ? validRange(draft.from, draft.to, today, maxDays) : "시작일과 종료일을 고르세요";
  const ready = problem === null;
  const selectedFrom = isIsoDay(draft.from) ? parseISO(draft.from) : undefined;
  const selectedTo = isIsoDay(draft.to) ? parseISO(draft.to) : undefined;
  const [month, setMonth] = useState<Date>(() => selectedTo ?? parseISO(today));

  function pickToday() {
    setMonth(parseISO(today));
    setDraft(pickDay(draft, today));
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (ready) onApply(draft);
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end gap-2">
        <label className="flex flex-col gap-1 text-xs text-ink-2">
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
        <span className="pb-2 text-ink-3" aria-hidden="true">
          ~
        </span>
        <label className="flex flex-col gap-1 text-xs text-ink-2">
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
        month={month}
        onMonthChange={setMonth}
        disabled={{ after: parseISO(today) }}
        selected={selectedFrom ? { from: selectedFrom, to: selectedTo } : undefined}
        onSelect={(_range, picked) => setDraft(pickDay(draft, toIso(picked)))}
        classNames={calendarClasses}
      />
      <p className={cx("text-xs", ready ? "text-ink-3" : "text-ink-2")} aria-live="polite">
        {problem ?? `최대 ${maxDays}일, 오늘 이후 날짜는 고를 수 없습니다`}
      </p>
      <div className="flex justify-end gap-2">
        <Button className="mr-auto" onClick={pickToday}>
          오늘
        </Button>
        <Button onClick={onCancel}>취소</Button>
        <Button type="submit" variant="primary" disabled={!ready}>
          적용
        </Button>
      </div>
    </form>
  );
}
