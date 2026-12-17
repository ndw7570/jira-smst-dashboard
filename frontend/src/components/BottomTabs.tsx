import { NavLink } from "react-router-dom";
import { criteriaNav, mainNav } from "../navItems";
import styles from "./BottomTabs.module.css";

export function BottomTabs() {
  return (
    <nav aria-label="화면 탭" className={styles.tabs}>
      {[...mainNav, criteriaNav].map((item) => (
        <NavLink
          key={item.to}
          to={item.to}
          end
          className={({ isActive }) => (isActive ? `${styles.tab} ${styles.on}` : styles.tab)}
        >
          {item.tabLabel}
        </NavLink>
      ))}
    </nav>
  );
}
