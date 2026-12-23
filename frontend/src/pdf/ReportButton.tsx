import { useRef, useState } from "react";
import { useDashboard } from "../api/dashboard";
import { Button } from "../components/ui/Button";
import { Popover } from "../components/ui/Popover";
import { usePeriod } from "../period/usePeriod";
import { REPORT_KINDS, REPORT_KIND_LABEL, type ReportKind } from "./reportKind";

export const POPUP_BLOCKED = "새 탭을 열지 못했습니다. 팝업 차단을 풀어 주세요";

export function ReportButton() {
  const period = usePeriod();
  const ready = useDashboard(period).data !== undefined;
  const [choosing, setChoosing] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  function openReport(kind: ReportKind) {
    const path = `/print?${new URLSearchParams({ kind, from: period.from, to: period.to }).toString()}`;
    setChoosing(false);
    setBlocked(window.open(path, "_blank") === null);
  }
  return (
    <>
      <div className="relative">
        <Button
          ref={buttonRef}
          variant="ghost"
          disabled={!ready}
          aria-expanded={choosing}
          aria-haspopup="dialog"
          onClick={() => setChoosing((open) => !open)}
        >
          보고서 PDF
        </Button>
        {choosing ? (
          <Popover label="보고서 PDF" anchor={buttonRef} onClose={() => setChoosing(false)} className="flex flex-col gap-1">
            {REPORT_KINDS.map((kind) => (
              <Button key={kind} variant="ghost" className="justify-start" onClick={() => openReport(kind)}>
                {REPORT_KIND_LABEL[kind]}
              </Button>
            ))}
          </Popover>
        ) : null}
      </div>
      {blocked ? (
        <span role="alert" className="text-xs text-bad-ink">
          {POPUP_BLOCKED}
        </span>
      ) : null}
    </>
  );
}
