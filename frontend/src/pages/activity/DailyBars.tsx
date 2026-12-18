import { forwardRef, useCallback, useContext, useRef, type ChangeEvent } from "react";
import type { DayValue } from "../../api/dashboard";
import { Card } from "../../components/ui/Card";
import { ErrorBox } from "../../components/ErrorBox";
import { dayKo, weekdayKo } from "../../format";
import { cx, focusRing } from "../../lib/cx";
import { ForcedTheme, type Theme } from "../../theme";
import { useOpenPanel } from "../../unit/unitPanelContext";
import { ToolDot } from "../overview/ToolDot";
import { TOOL_NAME, type ToolKey } from "../overview/tools";
import { dailyOption } from "./barOptions";
import { ChartBox } from "./ChartBox";

interface DailyBarsProps {
  tool: ToolKey;
  daily: DayValue[] | null;
  error: string | null;
}

interface DayPickerProps {
  daily: DayValue[];
  onPick: (day: string, opener: HTMLElement) => void;
}

const DayPicker = forwardRef<HTMLSelectElement, DayPickerProps>(function DayPicker({ daily, onPick }, ref) {
  const days = daily
    .filter((item) => item.value > 0)
    .map((item) => item.day)
    .reverse();
  if (days.length === 0) return null;
  function onChange(event: ChangeEvent<HTMLSelectElement>) {
    if (event.target.value) onPick(event.target.value, event.currentTarget);
  }
  return (
    <select
      ref={ref}
      aria-label="날짜 고르기"
      value=""
      onChange={onChange}
      className={cx(
        "ml-auto h-8 rounded-md border border-gray-200 bg-white px-2 text-sm text-gray-700",
        "dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200",
        focusRing,
      )}
    >
      <option value="">날짜 고르기</option>
      {days.map((day) => (
        <option key={day} value={day}>
          {dayKo(day)} ({weekdayKo(day)})
        </option>
      ))}
    </select>
  );
});

export function DailyBars({ tool, daily, error }: DailyBarsProps) {
  const title = `${TOOL_NAME[tool]} 일별 활동`;
  const openPanel = useOpenPanel();
  const printing = useContext(ForcedTheme) !== null;
  const pickerRef = useRef<HTMLSelectElement>(null);
  const build = useCallback((theme: Theme) => dailyOption(tool, daily ?? [], theme), [tool, daily]);
  const openDay = useCallback(
    (day: string, opener: HTMLElement) => openPanel({ kind: "day", tool, day }, opener),
    [openPanel, tool],
  );
  const onBar = useCallback(
    (dataIndex: number, chart: HTMLElement) => {
      const item = daily?.[dataIndex];
      if (item === undefined) throw new Error(`no daily bar at ${dataIndex}`);
      openDay(item.day, pickerRef.current ?? chart);
    },
    [daily, openDay],
  );
  return (
    <Card role="region" aria-label={title}>
      <div className="flex items-center gap-2">
        <h3 className="flex items-center gap-2 font-semibold">
          <ToolDot tool={tool} />
          {title}
        </h3>
        {daily === null || printing ? null : <DayPicker ref={pickerRef} daily={daily} onPick={openDay} />}
      </div>
      {daily === null ? (
        <div className="mt-3">
          <ErrorBox reason={error ?? ""} />
        </div>
      ) : daily.length === 0 ? (
        <p className="mt-3 py-10 text-center text-sm text-gray-400">해당 데이터 없음</p>
      ) : (
        <ChartBox label={`${title} 그림`} build={build} height="h-64" onClick={onBar} />
      )}
    </Card>
  );
}
