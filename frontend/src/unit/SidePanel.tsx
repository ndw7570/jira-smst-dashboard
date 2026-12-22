import { useId, useRef } from "react";
import { createPortal } from "react-dom";
import type { QueryPeriod } from "../api/dashboard";
import { CollectContent } from "../components/CollectPanel";
import { Button } from "../components/ui/Button";
import { useModalFocus } from "../components/ui/useModalFocus";
import { cx } from "../lib/cx";
import { LoginContent } from "../logins/LoginContent";
import { DayContent } from "./DayContent";
import { JiraRiskContent } from "./JiraRiskContent";
import { RiskContent } from "./RiskContent";
import { UnitContent } from "./UnitPanel";
import type { PanelTarget } from "./unitPanelContext";

interface SidePanelProps {
  target: PanelTarget;
  opener: HTMLElement;
  period: QueryPeriod;
  closing: boolean;
  still: boolean;
  onClose: () => void;
  onShow: (target: PanelTarget) => void;
}

export interface ContentProps<T extends PanelTarget> {
  target: T;
  period: QueryPeriod;
  titleId: string;
  show: (target: PanelTarget) => void;
}

function Content({ target, ...rest }: ContentProps<PanelTarget>) {
  if (target.kind === "unit") return <UnitContent target={target} {...rest} />;
  if (target.kind === "day") return <DayContent target={target} {...rest} />;
  if (target.kind === "collect") return <CollectContent target={target} {...rest} />;
  if (target.kind === "login") return <LoginContent target={target} {...rest} />;
  if (target.kind === "jira-risk") return <JiraRiskContent target={target} {...rest} />;
  return <RiskContent target={target} {...rest} />;
}

export function SidePanel({ target, opener, period, closing, still, onClose, onShow }: SidePanelProps) {
  const panelRef = useRef<HTMLElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  useModalFocus(panelRef, { active: !closing, onEscape: onClose, initial: closeRef, restoreTo: opener });

  function show(next: PanelTarget) {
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
          "fixed inset-0 z-40 bg-scrim",
          !still && (closing ? "animate-[backdrop-out_150ms_ease-in_forwards]" : "animate-[backdrop-in_150ms_ease-out]"),
        )}
      />
      <aside
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={cx(
          "fixed inset-y-0 right-0 z-50 flex w-140 max-w-full flex-col border-l shadow-xl",
          "border-line bg-surface text-ink",
          !still && (closing ? "animate-[panel-out_150ms_ease-in_forwards]" : "animate-[panel-in_200ms_ease-out]"),
        )}
      >
        <Button
          ref={closeRef}
          variant="secondary"
          aria-label="닫기"
          className="absolute right-4 top-3 h-8 min-h-8 w-8 px-0"
          onClick={onClose}
        >
          ✕
        </Button>
        <Content target={target} period={period} titleId={titleId} show={show} />
      </aside>
    </div>,
    document.body,
  );
}
