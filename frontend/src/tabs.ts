export interface TabItem {
  to: string;
  label: string;
  period: boolean;
}

export const mainTabs: TabItem[] = [
  { to: "/", label: "개요", period: true },
  { to: "/activity", label: "활용 현황", period: true },
  { to: "/projects", label: "프로젝트 현황", period: true },
  { to: "/people", label: "이용자별 현황", period: true },
  { to: "/criteria", label: "판단 기준", period: false },
];

export const accountsTab: TabItem = { to: "/accounts", label: "계정 관리", period: false };

export const peopleWorkTab: TabItem = { to: "/people-work", label: "이용자별 프로젝트 현황", period: true };

export const peopleSubTabs: TabItem[] = [
  { to: "/people-work", label: "프로젝트 현황", period: true },
  { to: "/people", label: "이용자 현황", period: true },
];

export const allTabs: TabItem[] = [...mainTabs, peopleWorkTab, accountsTab];

export function visibleTabs(isAdmin: boolean, peopleWork = false): TabItem[] {
  if (!isAdmin) return mainTabs;
  const withWork = peopleWork ? mainTabs.map((tab) => (tab.to === "/people" ? peopleWorkTab : tab)) : mainTabs;
  return [...withWork.filter((tab) => tab.to !== "/criteria"), accountsTab, ...withWork.filter((tab) => tab.to === "/criteria")];
}

export function subTabsFor(tabs: TabItem[], pathname: string): TabItem[] {
  if (!tabs.includes(peopleWorkTab)) return [];
  return peopleSubTabs.some((tab) => tab.to === pathname) ? peopleSubTabs : [];
}

export function showsPeriod(pathname: string) {
  return allTabs.find((tab) => tab.to === pathname)?.period ?? true;
}
