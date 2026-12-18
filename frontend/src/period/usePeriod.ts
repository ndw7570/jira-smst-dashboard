import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";
import { useSearchParams } from "react-router-dom";
import { presetOf, presetRange, todayKst, type Preset, type Range } from "./period";

const listeners = new Set<() => void>();

export function refreshToday() {
  listeners.forEach((listener) => listener());
}

function subscribe(onChange: () => void) {
  listeners.add(onChange);
  return () => {
    listeners.delete(onChange);
  };
}

export function useTodayKst() {
  return useSyncExternalStore(subscribe, () => todayKst());
}

export interface PeriodState extends Range {
  preset: Preset | null;
  setPreset: (days: Preset) => void;
  setRange: (range: Range) => void;
}

function rangeOf(params: URLSearchParams, today: string): Range {
  const from = params.get("from");
  const to = params.get("to");
  if (from === null && to === null) return presetRange(30, today);
  return { from: from ?? "", to: to ?? "" };
}

export function periodSearch(params: URLSearchParams) {
  const kept = new URLSearchParams();
  ["from", "to"].forEach((key) => {
    const value = params.get(key);
    if (value !== null) kept.set(key, value);
  });
  const text = kept.toString();
  return text ? `?${text}` : "";
}

export function usePeriod(): PeriodState {
  const [params, setParams] = useSearchParams();
  const today = useTodayKst();
  const range = rangeOf(params, today);

  const setRange = useCallback(
    (next: Range) =>
      setParams((current) => {
        const updated = new URLSearchParams(current);
        updated.set("from", next.from);
        updated.set("to", next.to);
        return updated;
      }),
    [setParams],
  );

  const setPreset = useCallback((days: Preset) => setRange(presetRange(days, todayKst())), [setRange]);

  return { ...range, preset: presetOf(range, today), setPreset, setRange };
}

export function usePresetFollowsToday() {
  const [params, setParams] = useSearchParams();
  const today = useTodayKst();
  const seen = useRef(today);

  useEffect(() => {
    const before = seen.current;
    seen.current = today;
    if (before === today) return;
    const from = params.get("from");
    const to = params.get("to");
    if (from === null || to === null) return;
    const preset = presetOf({ from, to }, before);
    if (preset === null) return;
    const next = presetRange(preset, today);
    setParams(
      (current) => {
        const updated = new URLSearchParams(current);
        updated.set("from", next.from);
        updated.set("to", next.to);
        return updated;
      },
      { replace: true },
    );
  }, [today, params, setParams]);
}
