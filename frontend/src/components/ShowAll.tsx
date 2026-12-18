import { useContext, useId, useState, type ReactNode } from "react";
import { fmtNum } from "../format";
import { ForcedTheme } from "../theme";
import { Button } from "./ui/Button";

export interface ShowAll<T> {
  visible: T[];
  controlsId: string;
  toggle: ReactNode;
}

export function useShowAll<T>(rows: T[], limit: number): ShowAll<T> {
  const [all, setAll] = useState(false);
  const controlsId = useId();
  const printing = useContext(ForcedTheme) !== null;
  if (printing) {
    const cut = rows.length - limit;
    const note = cut > 0 ? <p className="mt-1 text-xs text-gray-400">외 {fmtNum(cut)}건</p> : null;
    return { visible: rows.slice(0, limit), controlsId, toggle: note };
  }
  const toggle =
    rows.length > limit ? (
      <Button
        variant="ghost"
        className="mt-1"
        aria-expanded={all}
        aria-controls={controlsId}
        onClick={() => setAll((shown) => !shown)}
      >
        {all ? "접기" : `전체 보기 (${fmtNum(rows.length)})`}
      </Button>
    ) : null;
  return { visible: all ? rows : rows.slice(0, limit), controlsId, toggle };
}
