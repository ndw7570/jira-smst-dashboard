import type { ToolChoice } from "../../people/filter";

interface LegendItem {
  key: "j" | "s";
  swatch: string;
  text: string;
}

const JIRA_TEXT = "Jira 활동 티켓, 이름에서";
const SS_TEXT = "Smartsheet 활동 행, 이름에서";

function itemsOf(tool: ToolChoice): LegendItem[] {
  const jira = (direction: string): LegendItem => ({ key: "j", swatch: "bg-jira", text: `${JIRA_TEXT} ${direction}으로 자람` });
  const ss: LegendItem = { key: "s", swatch: "bg-ss", text: `${SS_TEXT} 오른쪽으로 자람` };
  if (tool === "j") return [jira("오른쪽")];
  if (tool === "s") return [ss];
  return [jira("왼쪽"), ss];
}

export function BarLegend({ tool }: { tool: ToolChoice }) {
  return (
    <p data-testid="bar-legend" className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-ink-3">
      {itemsOf(tool).map((item) => (
        <span key={item.key}>
          <span aria-hidden="true" className={`mr-1.5 inline-block h-2 w-3.5 rounded-[3px] ${item.swatch}`} />
          {item.text}
        </span>
      ))}
      <span>막대 길이는 그 도구에서 가장 많은 사람을 100으로</span>
    </p>
  );
}
