import { useState } from "react";
import { Outlet, useLocation, useSearchParams } from "react-router-dom";
import { useDashboard } from "../api/dashboard";
import { ApiError } from "../api/envelope";
import { useIsAdmin } from "../auth/useMe";
import { PeriodControl } from "../period/PeriodControl";
import { periodSearch, usePeriod, usePresetFollowsToday } from "../period/usePeriod";
import { accountsTab, mainTabs, showsPeriod } from "../tabs";
import { ownSearch, tabSearch, TabMemoryContext, type TabMemory } from "../tabMemory";
import { UnitPanelProvider } from "../unit/UnitPanelProvider";
import { TopBar } from "./TopBar";
import { Button } from "./ui/Button";
import { TabNavigation, TabNavigationLink } from "./ui/TabNavigation";

function PeriodError({ message, onReset }: { message: string; onReset: () => void }) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center gap-3 rounded-lg border border-gray-200 bg-white px-4 py-3 text-sm dark:border-gray-800 dark:bg-gray-900"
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
  const { pathname } = useLocation();
  const [params] = useSearchParams();
  const search = periodSearch(params);
  const tabs = isAdmin ? [...mainTabs, accountsTab] : mainTabs;
  const withPeriod = showsPeriod(pathname);
  const [memory, setMemory] = useState<TabMemory>({});
  const own = ownSearch(params);
  const known = [...mainTabs, accountsTab].some((tab) => tab.to === pathname);
  if (known && (memory[pathname] ?? "") !== own) setMemory({ ...memory, [pathname]: own });

  return (
    <TabMemoryContext.Provider value={memory}>
      <UnitPanelProvider>
        <div className="min-h-screen">
          <header className="sticky top-0 z-20 border-b border-gray-200 bg-white/90 backdrop-blur dark:border-gray-800 dark:bg-gray-950/90">
            <div className="mx-auto max-w-7xl px-4 sm:px-6">
              <TopBar />
              <div className="flex flex-wrap items-end justify-between gap-x-3 gap-y-1">
                <TabNavigation aria-label="화면" className="-mx-3">
                  {tabs.map((tab) => (
                    <TabNavigationLink
                      key={tab.to}
                      to={{ pathname: tab.to, search: tabSearch(search, memory[tab.to]) }}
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
            </div>
          </header>
          <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">{withPeriod ? <Main /> : <Outlet />}</main>
        </div>
      </UnitPanelProvider>
    </TabMemoryContext.Provider>
  );
}
