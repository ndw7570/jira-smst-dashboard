export interface NavItem {
  to: string;
  label: string;
  tabLabel: string;
  icon: string;
}

export const mainNav: NavItem[] = [
  { to: "/", label: "개요", tabLabel: "개요", icon: "◎" },
  { to: "/people", label: "사람별 현황", tabLabel: "사람별", icon: "☰" },
  { to: "/activity", label: "활용 현황", tabLabel: "활용", icon: "▤" },
];

export const criteriaNav: NavItem = { to: "/criteria", label: "판단 기준", tabLabel: "기준", icon: "ⓘ" };

export const accountsNav: NavItem = { to: "/accounts", label: "계정 관리", tabLabel: "계정", icon: "⚙" };
