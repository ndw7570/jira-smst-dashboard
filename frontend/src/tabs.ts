export interface TabItem {
  to: string;
  label: string;
  period: boolean;
}

export const mainTabs: TabItem[] = [
  { to: "/", label: "개요", period: true },
  { to: "/people", label: "사람별 현황", period: true },
  { to: "/projects", label: "프로젝트별 현황", period: true },
  { to: "/activity", label: "활용 현황", period: true },
  { to: "/criteria", label: "판단 기준", period: false },
];

export const accountsTab: TabItem = { to: "/accounts", label: "계정 관리", period: false };

export function showsPeriod(pathname: string) {
  return [...mainTabs, accountsTab].find((tab) => tab.to === pathname)?.period ?? true;
}
