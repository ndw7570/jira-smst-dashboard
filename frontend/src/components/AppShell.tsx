import { useState } from "react";
import { Outlet, useLocation, useSearchParams } from "react-router-dom";
import { useDashboard } from "../api/dashboard";
import { ApiError } from "../api/envelope";
import { useIsAdmin, useShowsPeopleWork } from "../auth/useMe";
import { PeriodControl } from "../period/PeriodControl";
import { periodSearch, usePeriod, usePresetFollowsToday } from "../period/usePeriod";
import { allTabs, showsPeriod, subTabsFor, visibleTabs, type TabItem } from "../tabs";
import { ownSearch, tabSearch, TabMemoryContext, type TabMemory } from "../tabMemory";
import { UnitPanelProvider } from "../unit/UnitPanelProvider";
import { TopBar } from "./TopBar";
import { Button } from "./ui/Button";
import { TabNavigation, TabNavigationLink } from "./ui/TabNavigation";

function PeriodError({ message, onReset }: { message: string; onReset: () => void }) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center gap-3 rounded-lg border border-line bg-surface px-4 py-3 text-sm"
    >
      <span>{message}</span>
      <Button variant="primary" onClick={onReset}>
        최근 30일로
      </Button>
    </div>
  );
}

function Main() {
  const period = usePeriod();
  const dashboard = useDashboard(period);
  const error = dashboard.error;
  if (error instanceof ApiError && error.code === "INVALID_PERIOD") {
    return <PeriodError message={error.message} onReset={() => period.setPreset(30)} />;
  }
  return <Outlet />;
}

export function AppShell() {
  usePresetFollowsToday();
  const isAdmin = useIsAdmin();
  const peopleWork = useShowsPeopleWork();
  const { pathname } = useLocation();
  const [params] = useSearchParams();
  const search = periodSearch(params);
  const tabs = visibleTabs(isAdmin, peopleWork);
  const subTabs = subTabsFor(tabs, pathname);
  const withPeriod = showsPeriod(pathname);
  const [memory, setMemory] = useState<TabMemory>({});
  const own = ownSearch(params);
  const known = allTabs.some((tab) => tab.to === pathname);
  if (known && (memory[pathname] ?? "") !== own) setMemory({ ...memory, [pathname]: own });
  const linkTo = (tab: TabItem) => ({ pathname: tab.to, search: tabSearch(search, memory[tab.to]) });

  return (
    <TabMemoryContext.Provider value={memory}>
      <UnitPanelProvider>
        <div className="min-h-screen">
          <header className="sticky top-0 z-20 border-b border-line bg-page/90 backdrop-blur">
            <div className="px-6">
              <TopBar />
              <div className="flex flex-wrap items-end justify-between gap-x-3 gap-y-1">
                <TabNavigation aria-label="화면" className="-mx-3">
                  {tabs.map((tab) => (
                    <TabNavigationLink
                      key={tab.to}
                      to={linkTo(tab)}
                      active={subTabs.length > 0 && tab.to === subTabs[0].to}
                    >
                      {tab.label}
                    </TabNavigationLink>
                  ))}
                </TabNavigation>
                {withPeriod ? (
                  <div className="mb-2">
                    <PeriodControl />
                  </div>
                ) : null}
              </div>
              {subTabs.length === 0 ? null : (
                <TabNavigation aria-label="이용자별 프로젝트 현황 메뉴" className="-mx-3">
                  {subTabs.map((tab) => (
                    <TabNavigationLink key={tab.to} to={linkTo(tab)} className="py-2">
                      {tab.label}
                    </TabNavigationLink>
                  ))}
                </TabNavigation>
              )}
            </div>
          </header>
          <main className="px-6 py-6">{withPeriod ? <Main /> : <Outlet />}</main>
        </div>
      </UnitPanelProvider>
    </TabMemoryContext.Provider>
  );
}
