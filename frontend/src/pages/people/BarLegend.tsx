import { fmtNum } from "../../format";
import type { ToolChoice } from "../../people/filter";
import type { BarScale, BarScales } from "./PersonRow";

interface LegendItem {
  key: "j" | "s";
  name: string;
  swatch: string;
  text: string;
}

const JIRA_TEXT = "Jira 활동 티켓, 이름에서";
const SS_TEXT = "Smartsheet 활동 행, 이름에서";

function itemsOf(tool: ToolChoice): LegendItem[] {
  const jira = (direction: string): LegendItem => ({ key: "j", name: "Jira", swatch: "bg-jira", text: `${JIRA_TEXT} ${direction}으로 자람` });
  const ss: LegendItem = { key: "s", name: "Smartsheet", swatch: "bg-ss", text: `${SS_TEXT} 오른쪽으로 자람` };
  if (tool === "j") return [jira("오른쪽")];
  if (tool === "s") return [ss];
  return [jira("왼쪽"), ss];
}

function scaleText(name: string, scale: BarScale | null): string {
  if (scale === null) return `${name} 막대 없음, 모두 0건`;
  const basis = scale.basis === "p95" ? "상위 5% 지점" : "최대";
  return `${name} 막대 100 = ${basis} ${fmtNum(scale.value)}건`;
}

export function BarLegend({ tool, scales }: { tool: ToolChoice; scales: BarScales }) {
  const items = itemsOf(tool);
  return (
    <p data-testid="bar-legend" className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-ink-3">
      {items.map((item) => (
        <span key={item.key}>
          <span aria-hidden="true" className={`mr-1.5 inline-block h-2 w-3.5 rounded-[3px] ${item.swatch}`} />
          {item.text}
        </span>
      ))}
      {items.map((item) => (
        <span key={`scale-${item.key}`}>{scaleText(item.name, scales[item.key])}</span>
      ))}
    </p>
  );
}
