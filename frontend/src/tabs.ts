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

export function visibleTabs(isAdmin: boolean): TabItem[] {
  if (!isAdmin) return mainTabs;
  return [...mainTabs.filter((tab) => tab.to !== "/criteria"), accountsTab, ...mainTabs.filter((tab) => tab.to === "/criteria")];
}

export function showsPeriod(pathname: string) {
  return [...mainTabs, accountsTab].find((tab) => tab.to === pathname)?.period ?? true;
}
