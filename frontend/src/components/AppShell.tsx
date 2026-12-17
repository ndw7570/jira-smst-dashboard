import { Outlet } from "react-router-dom";
import { useStatusPoll } from "../api/dashboard";
import { useLayout } from "../useLayout";
import styles from "./AppShell.module.css";
import { BottomTabs } from "./BottomTabs";
import { SideNav } from "./SideNav";
import { TopBar } from "./TopBar";

export function AppShell() {
  useStatusPoll();
  const layout = useLayout();
  const mobile = layout === "mobile";

  return (
    <div className={styles.app} data-layout={layout}>
      <TopBar mobile={mobile} />
      {mobile ? null : <SideNav compact={layout === "icons"} />}
      <main className={styles.main}>
        <Outlet />
      </main>
      {mobile ? <BottomTabs /> : null}
    </div>
  );
}
