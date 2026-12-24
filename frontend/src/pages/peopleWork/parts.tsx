import { Badge } from "../../components/ui/Badge";
import { cx } from "../../lib/cx";
import type { WorkToolKey } from "../../api/peopleWork";
import { sparkOf } from "./work";

interface Stages {
  task_total: number | null;
  doing: number | null;
  done: number | null;
}

type BarTone = "stage" | WorkToolKey;

const BAR_FILL: Record<BarTone, { done: string; doing: string }> = {
  stage: { done: "bg-ink-2", doing: "bg-ink-faint" },
  jira: { done: "bg-jira-3", doing: "bg-jira-1" },
  smartsheet: { done: "bg-ss-3", doing: "bg-ss-1" },
};

function share(part: number, whole: number): string {
  return `${((part * 100) / whole).toFixed(1)}%`;
}

export function StageBar({ stages, tone, rate }: { stages: Stages; tone: BarTone; rate: string }) {
  return (
    <div className="flex min-w-[200px] items-center gap-2">
      {stages.task_total === null ? (
        <span className="flex-1" />
      ) : stages.task_total === 0 ? (
        <span className="flex-1 text-ink-faint">맡은 티켓 없음</span>
      ) : (
        <div aria-hidden="true" className="flex h-2.5 flex-1 gap-0.5 overflow-hidden rounded-full bg-track">
          <span className={cx("h-full", BAR_FILL[tone].done)} style={{ width: share(stages.done ?? 0, stages.task_total) }} />
          <span className={cx("h-full", BAR_FILL[tone].doing)} style={{ width: share(stages.doing ?? 0, stages.task_total) }} />
        </div>
      )}
      <span data-testid="rate" className="num w-11 text-right font-semibold text-ink">
        {rate}
      </span>
    </div>
  );
}

export function Overdue({ value }: { value: number | null }) {
  if (value === null || value === 0) {
    return (
      <span data-testid="overdue" className="num text-ink-faint">
        {value === null ? "-" : "0"}
      </span>
    );
  }
  return (
    <Badge data-testid="overdue" variant="error" className="num">
      {value}
    </Badge>
  );
}

const TAG_CLASS: Record<WorkToolKey, string> = {
  jira: "bg-jira-soft text-jira-soft-ink",
  smartsheet: "bg-ss-soft text-ss-soft-ink",
};

const TAG_NAME: Record<WorkToolKey, string> = { jira: "Jira", smartsheet: "Smartsheet" };

const TAG_ORDER: WorkToolKey[] = ["jira", "smartsheet"];

export function ToolTags({ tools }: { tools: WorkToolKey[] }) {
  const shown = TAG_ORDER.filter((tool) => tools.includes(tool));
  if (shown.length === 0) return <span className="text-ink-faint">없음</span>;
  return (
    <div className="flex gap-1.5">
      {shown.map((tool) => (
        <Badge key={tool} className={cx("font-normal", TAG_CLASS[tool])}>
          {TAG_NAME[tool]}
        </Badge>
      ))}
    </div>
  );
}

const MIN_SPARK = 8;

export function Spark({ daily, max }: { daily: number[]; max: number }) {
  const { weekly, bars } = sparkOf(daily);
  return (
    <div
      data-testid="spark"
      role="img"
      aria-label={weekly ? "주마다 활동" : "날마다 활동"}
      className="flex h-[22px] w-[120px] items-end gap-px"
    >
      {bars.map((value, index) =>
        value === 0 ? (
          <span key={index} data-spark-bar className="h-px flex-1 bg-line-strong" />
        ) : (
          <span
            key={index}
            data-spark-bar
            className="flex-1 rounded-t-[1px] bg-act"
            style={{ height: `${Math.max(MIN_SPARK, (value * 100) / max)}%` }}
          />
        ),
      )}
    </div>
  );
}

export function sparkMax(dailies: number[][]): number {
  return Math.max(1, ...dailies.flatMap((daily) => sparkOf(daily).bars));
}

export function StageLegend() {
  const items: [string, string][] = [
    ["완료", "bg-ink-2"],
    ["진행 중", "bg-ink-faint"],
    ["할 일", "bg-track ring-1 ring-inset ring-line-strong"],
  ];
  return (
    <span data-testid="stage-legend" className="ml-auto flex items-center gap-3.5 text-xs text-ink-3">
      {items.map(([label, swatch]) => (
        <span key={label} className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className={cx("inline-block size-2.5 rounded-[3px]", swatch)} />
          {label}
        </span>
      ))}
    </span>
  );
}
