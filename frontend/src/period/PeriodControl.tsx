import { useRef, useState } from "react";
import { useDashboard } from "../api/dashboard";
import { Popover } from "../components/ui/Popover";
import { SegmentedControl, SegmentedItem } from "../components/ui/SegmentedControl";
import { periodLabel } from "./period";
import { RangePicker } from "./RangePicker";
import { usePeriod, useTodayKst } from "./usePeriod";

export const DEFAULT_MAX_DAYS = 365;

export function PeriodControl() {
  const period = usePeriod();
  const today = useTodayKst();
  const maxDays = useDashboard(period).data?.max_days ?? DEFAULT_MAX_DAYS;
  const [picking, setPicking] = useState(false);
  const pickRef = useRef<HTMLButtonElement>(null);

  function close() {
    setPicking(false);
  }

  return (
    <div role="group" aria-label="조회 기간" className="relative flex items-center gap-2">
      <SegmentedControl>
        <SegmentedItem pressed={period.preset === 7} onClick={() => period.setPreset(7)}>
          7일
        </SegmentedItem>
        <SegmentedItem pressed={period.preset === 30} onClick={() => period.setPreset(30)}>
          30일
        </SegmentedItem>
        <SegmentedItem
          ref={pickRef}
          pressed={period.preset === null}
          aria-expanded={picking}
          aria-haspopup="dialog"
          onClick={() => setPicking((open) => !open)}
        >
          기간 선택
        </SegmentedItem>
      </SegmentedControl>
      <span className="num text-xs text-gray-500 dark:text-gray-400">{periodLabel(period.from, period.to)}</span>
      {picking ? (
        <Popover label="기간 선택" anchor={pickRef} onClose={close} className="p-3">
          <RangePicker
            initial={{ from: period.from, to: period.to }}
            today={today}
            maxDays={maxDays}
            onCancel={() => {
              close();
              pickRef.current?.focus();
            }}
            onApply={(range) => {
              period.setRange(range);
              close();
              pickRef.current?.focus();
            }}
          />
        </Popover>
      ) : null}
    </div>
  );
}
