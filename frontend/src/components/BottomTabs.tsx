import { NavLink } from "react-router-dom";
import { useIsAdmin } from "../auth/useMe";
import { accountsNav, criteriaNav, mainNav } from "../navItems";
import styles from "./BottomTabs.module.css";

export function BottomTabs() {
  const isAdmin = useIsAdmin();
  const items = isAdmin
    ? [...mainNav, criteriaNav, accountsNav]
    : [...mainNav, criteriaNav];
  return (
    <nav aria-label="화면 탭" className={styles.tabs}>
      {items.map((item) => (
        <NavLink
          key={item.to}
          to={item.to}
          end
          className={({ isActive }) =>
            isActive ? `${styles.tab} ${styles.on}` : styles.tab
          }
        >
          {item.tabLabel}
        </NavLink>
      ))}
    </nav>
  );
}
