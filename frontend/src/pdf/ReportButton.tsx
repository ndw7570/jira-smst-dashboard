import { useState } from "react";
import { useDashboard } from "../api/dashboard";
import { Button } from "../components/ui/Button";
import { usePeriod } from "../period/usePeriod";

export const POPUP_BLOCKED = "새 탭을 열지 못했습니다. 팝업 차단을 풀어 주세요";

export function ReportButton() {
  const period = usePeriod();
  const ready = useDashboard(period).data !== undefined;
  const [blocked, setBlocked] = useState(false);
  function openReport() {
    const path = `/print?${new URLSearchParams({ from: period.from, to: period.to }).toString()}`;
    setBlocked(window.open(path, "_blank") === null);
  }
  return (
    <>
      <Button variant="ghost" disabled={!ready} onClick={openReport}>
        보고서 PDF
      </Button>
      {blocked ? (
        <span role="alert" className="text-xs text-bad-ink">
          {POPUP_BLOCKED}
        </span>
      ) : null}
    </>
  );
}
