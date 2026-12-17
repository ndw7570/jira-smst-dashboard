import { NavLink } from "react-router-dom";
import { useIsAdmin } from "../auth/useMe";
import { accountsNav, criteriaNav, mainNav, type NavItem } from "../navItems";
import styles from "./SideNav.module.css";

interface SideNavProps {
  compact: boolean;
}

function Item({ item, compact }: { item: NavItem; compact: boolean }) {
  return (
    <NavLink
      to={item.to}
      end
      aria-label={compact ? item.label : undefined}
      title={compact ? item.label : undefined}
      className={({ isActive }) =>
        isActive ? `${styles.link} ${styles.on}` : styles.link
      }
    >
      <span aria-hidden="true">{item.icon}</span>
      {compact ? null : <span>{item.label}</span>}
    </NavLink>
  );
}

export function SideNav({ compact }: SideNavProps) {
  const isAdmin = useIsAdmin();
  return (
    <nav
      aria-label="화면"
      data-compact={compact ? "true" : undefined}
      className={compact ? `${styles.side} ${styles.compact}` : styles.side}
    >
      {mainNav.map((item) => (
        <Item key={item.to} item={item} compact={compact} />
      ))}
      <span className={styles.gap} />
      <Item item={criteriaNav} compact={compact} />
      {isAdmin ? <Item item={accountsNav} compact={compact} /> : null}
    </nav>
  );
}
