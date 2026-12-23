import { useDashboard } from "../api/dashboard";
import { ErrorBox } from "../components/ErrorBox";
import { SearchInput } from "../components/SearchInput";
import { Card } from "../components/ui/Card";
import { SegmentedControl, SegmentedItem } from "../components/ui/SegmentedControl";
import { usePeriod } from "../period/usePeriod";
import {
  filterProjects,
  projectCounts,
  projectRows,
  sortProjects,
  type ProjectFilter,
  type ProjectTool,
} from "../projects/rows";
import { useOpenUnit } from "../unit/unitPanelContext";
import { ProjectsTable } from "./projects/ProjectsTable";
import { useProjectParams } from "./projects/useProjectParams";

const TOOLS: [ProjectTool, string][] = [
  ["j", "Jira"],
  ["s", "Smartsheet"],
];

const FILTERS: [ProjectFilter, string][] = [
  ["all", "전체"],
  ["active", "활동"],
  ["quiet", "활동 없음"],
];

function reasonOf(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

export function ProjectsPage() {
  const { from, to } = usePeriod();
  const dashboard = useDashboard({ from, to });
  const openUnit = useOpenUnit();
  const { tool, filter, query, sort, setTool, setFilter, setQuery, toggleSort } = useProjectParams();
  const data = dashboard.data;

  if (data === undefined) {
    return (
      <section className="flex flex-col gap-4">
        <h2 className="text-xl font-semibold">프로젝트 현황</h2>
        {dashboard.isError ? (
          <ErrorBox reason={reasonOf(dashboard.error)} />
        ) : (
          <p className="text-sm text-ink-3">불러오는 중</p>
        )}
      </section>
    );
  }

  const toolData = tool === "j" ? data.tools.jira : data.tools.smartsheet;
  const toolError = tool === "j" ? data.J.error : data.S.error;
  const all = toolData === null ? [] : projectRows(toolData, tool, data.period.to);
  const counts = projectCounts(all);
  const rows = sortProjects(filterProjects(all, filter, query), sort);

  return (
    <section className="flex min-w-0 flex-col gap-4">
      <h2 className="text-xl font-semibold">프로젝트 현황</h2>
      <div className="flex flex-wrap items-center gap-3">
        <SegmentedControl role="group" aria-label="도구">
          {TOOLS.map(([key, label]) => (
            <SegmentedItem key={key} pressed={tool === key} onClick={() => setTool(key)}>
              {label}
            </SegmentedItem>
          ))}
        </SegmentedControl>
        <SegmentedControl role="group" aria-label="활동 필터">
          {FILTERS.map(([key, label]) => (
            <SegmentedItem key={key} pressed={filter === key} onClick={() => setFilter(key)}>
              {label} <span className="num">{counts[key]}</span>
            </SegmentedItem>
          ))}
        </SegmentedControl>
        <SearchInput
          aria-label="이름 검색"
          placeholder="이름 검색"
          value={query}
          onCommit={setQuery}
          className="min-w-48 rounded-md border border-line-strong bg-surface px-3 py-1.5 text-sm"
        />
      </div>
      {toolData === null ? (
        <ErrorBox reason={toolError ?? ""} />
      ) : (
        <Card className="p-0">
          <ProjectsTable
            tool={tool}
            rows={rows}
            sort={sort}
            onSort={toggleSort}
            onOpen={(row, element) => openUnit({ id: row.id, name: row.name }, element)}
          />
        </Card>
      )}
    </section>
  );
}
