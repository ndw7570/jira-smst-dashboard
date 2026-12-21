import { useContext } from "react";
import type { Dashboard } from "../../api/dashboard";
import { ForcedTheme } from "../../theme";
import { CrossCard } from "./CrossCard";
import { DailyAreaCard } from "./DailyAreaCard";
import { KpiCards } from "./KpiCards";
import { LevelTable } from "./LevelTable";
import { NoticeLine } from "./NoticeLine";
import { ProjectBars } from "./ProjectBars";
import { ReclaimCard } from "./ReclaimCard";
import { ReclaimDetail } from "./ReclaimDetail";
import { ConcentrationCard, IdleSpanCard, WeekdayCard } from "./SpreadCards";
import { TOOL_KEYS } from "./tools";

const SCREEN = {
  kpi: "grid grid-cols-1 gap-4 sm:grid-cols-2 min-[1101px]:grid-cols-4",
  three: "grid grid-cols-1 gap-4 min-[1101px]:grid-cols-[1fr_1.6fr_1fr]",
  two: "grid grid-cols-1 gap-4 min-[1101px]:grid-cols-2",
  spread: "grid grid-cols-1 gap-4 min-[1101px]:grid-cols-[1.2fr_1fr_1fr]",
};

const PRINT = {
  kpi: "grid grid-cols-4 gap-4",
  three: "grid grid-cols-[1fr_1.6fr_1fr] gap-4",
  two: "grid grid-cols-2 gap-4",
  spread: "grid grid-cols-[1.2fr_1fr_1fr] gap-4",
};

export function OverviewBody({ data, withDetail }: { data: Dashboard; withDetail: boolean }) {
  const grid = useContext(ForcedTheme) === null ? SCREEN : PRINT;
  const { tools } = data;
  const errors = { jira: data.J.error, smartsheet: data.S.error };
  return (
    <>
      <NoticeLine tools={tools} from={data.period.from} />
      <KpiCards data={data} className={grid.kpi} />
      <div className={grid.three}>
        <CrossCard persons={data.persons} />
        <DailyAreaCard tools={tools} />
        <ReclaimCard total={data.reclaim_total} tools={tools} days={data.period.days} />
      </div>
      <div className={`${grid.two} items-start`}>
        {TOOL_KEYS.map((tool) => (
          <ProjectBars key={tool} tool={tool} data={tools[tool]} error={errors[tool]} />
        ))}
      </div>
      <div className={grid.spread}>
        <ConcentrationCard data={data} />
        <IdleSpanCard data={data} />
        <WeekdayCard data={data} />
      </div>
      <div className={`${grid.two} items-start`}>
        <LevelTable tools={tools} />
        {withDetail ? <ReclaimDetail data={data} /> : null}
      </div>
    </>
  );
}
