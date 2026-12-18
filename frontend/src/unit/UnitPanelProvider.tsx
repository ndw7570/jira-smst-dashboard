import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { usePeriod } from "../period/usePeriod";
import { prefersReducedMotion } from "../useLayout";
import { SidePanel } from "./SidePanel";
import { UnitPanelContext, type PanelTarget } from "./unitPanelContext";

const CLOSE_MS = 150;

interface Opened {
  target: PanelTarget;
  opener: HTMLElement;
  still: boolean;
}

export function UnitPanelProvider({ children }: { children: ReactNode }) {
  const { from, to } = usePeriod();
  const [opened, setOpened] = useState<Opened | null>(null);
  const [closing, setClosing] = useState(false);
  const timer = useRef<number | null>(null);
  const periodKey = `${from}|${to}`;
  const [shownPeriod, setShownPeriod] = useState(periodKey);

  if (shownPeriod !== periodKey) {
    setShownPeriod(periodKey);
    setOpened(null);
    setClosing(false);
  }

  const stopTimer = useCallback(() => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
  }, []);

  useEffect(() => stopTimer, [stopTimer]);

  const open = useCallback(
    (target: PanelTarget, opener: HTMLElement) => {
      stopTimer();
      setClosing(false);
      setOpened({ target, opener, still: prefersReducedMotion() });
    },
    [stopTimer],
  );

  const close = useCallback(() => {
    if (opened === null || closing) return;
    if (opened.still) {
      setOpened(null);
      return;
    }
    setClosing(true);
    timer.current = window.setTimeout(() => {
      timer.current = null;
      setOpened(null);
      setClosing(false);
    }, CLOSE_MS);
  }, [opened, closing]);

  const show = useCallback((target: PanelTarget) => {
    setOpened((current) => (current === null ? null : { ...current, target }));
  }, []);

  return (
    <UnitPanelContext.Provider value={open}>
      {children}
      {opened ? (
        <SidePanel
          target={opened.target}
          opener={opened.opener}
          period={{ from, to }}
          closing={closing}
          still={opened.still}
          onClose={close}
          onShow={show}
        />
      ) : null}
    </UnitPanelContext.Provider>
  );
}
