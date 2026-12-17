import type { Filter, PeopleSort, SortKey } from "./view/people";

export type PeopleViewState = { f: Filter; q: string; sort: PeopleSort | null };

export const FILTER_LABEL: Record<Filter, string> = { all: "전체", none: "미사용", low: "주의", act: "활성" };

export const SORT_LABEL: Record<SortKey, string> = {
  name: "이름",
  jst: "Jira 상태",
  jlast: "Jira 마지막 활동",
  jsp: "Jira 참여 스페이스",
  sst: "Smartsheet 상태",
  slast: "Smartsheet 마지막 활동",
  ssp: "Smartsheet 참여 시트",
};

export const DEFAULT_PEOPLE_VIEW: PeopleViewState = { f: "all", q: "", sort: null };

let remembered: PeopleViewState = DEFAULT_PEOPLE_VIEW;

export const lastPeopleView = (): PeopleViewState => remembered;

export function rememberPeopleView(view: PeopleViewState) {
  remembered = view;
}

export function pdfNote(view: PeopleViewState): string {
  const q = view.q.trim();
  const search = q ? ` · 검색어 "${q}"` : "";
  const sort = view.sort
    ? ` · 정렬: ${SORT_LABEL[view.sort.k]} ${view.sort.dir > 0 ? "오름차순" : "내림차순"}`
    : " · 미사용 · 주의 우선 정렬";
  return `표시 기준: ${FILTER_LABEL[view.f]}${search}${sort} · 참여 프로젝트: Jira 최근 30일 담당 · 등록 작업, Smartsheet 최근 30일 수정 · 작성 행 기준`;
}
