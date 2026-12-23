import { useQueryClient } from "@tanstack/react-query";
import { useRef, useState, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { DOT_TAG, dotState, referenceTime, useDashboard, useToolStates } from "../api/dashboard";
import { dayRoot } from "../api/day";
import { peopleWorkRoot } from "../api/peopleWork";
import { unitRoot } from "../api/unit";
import { useAuth } from "../auth/AuthProvider";
import { useMe } from "../auth/useMe";
import { cx, focusRing } from "../lib/cx";
import { shortStamp } from "../lib/format";
import { ReportButton } from "../pdf/ReportButton";
import { periodSearch, refreshToday, usePeriod } from "../period/usePeriod";
import { useIsMobile } from "../useLayout";
import { StatusDot } from "./StatusDot";
import { ThemeToggle } from "./ThemeToggle";
import { Button } from "./ui/Button";
import { Popover } from "./ui/Popover";

function RefreshButton() {
  const dashboard = useDashboard(usePeriod());
  const queryClient = useQueryClient();
  return (
    <Button
      variant="ghost"
      aria-busy={dashboard.isFetching}
      disabled={dashboard.data === undefined || dashboard.isFetching}
      onClick={() => {
        refreshToday();
        queryClient.removeQueries({ queryKey: unitRoot });
        queryClient.removeQueries({ queryKey: dayRoot });
        void queryClient.invalidateQueries({ queryKey: peopleWorkRoot });
        void dashboard.refetch();
      }}
    >
      {dashboard.isFetching ? "새로고침 중" : "새로고침"}
    </Button>
  );
}

const menuItemClass = cx(
  "flex min-h-9 w-full items-center rounded-md px-3 text-left text-sm text-ink-2 hover:bg-surface-2",
  focusRing,
);

function AccountItems() {
  const { signOut } = useAuth();
  return (
    <>
      <Link className={menuItemClass} to="/password">
        비밀번호 바꾸기
      </Link>
      <button type="button" className={menuItemClass} onClick={() => void signOut()}>
        로그아웃
      </button>
    </>
  );
}

function MenuButton({ label, ariaLabel, children }: { label: string; ariaLabel?: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLButtonElement>(null);
  return (
    <div className="relative">
      <Button
        ref={ref}
        variant="ghost"
        aria-label={ariaLabel}
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        {label}
      </Button>
      {open ? (
        <Popover label={ariaLabel ?? label} anchor={ref} onClose={() => setOpen(false)} className="flex flex-col gap-1">
          {children}
        </Popover>
      ) : null}
    </div>
  );
}

function TvLink() {
  const period = usePeriod();
  const [params] = useSearchParams();
  const enabled = useDashboard(period).data?.tv_enabled === true;
  if (!enabled) return null;
  const search = period.preset === 30 ? "" : periodSearch(params);
  return (
    <Link
      to={`/tv${search}`}
      className={cx(
        "inline-flex min-h-9 items-center rounded-md px-3 text-sm font-medium text-ink-2 hover:bg-surface-2",
        focusRing,
      )}
    >
      TV
    </Link>
  );
}

function Status() {
  const period = usePeriod();
  const dashboard = useDashboard(period);
  const states = useToolStates(period);
  const state = dotState(states);
  const at = referenceTime(states);
  let fetchNote = "";
  if (dashboard.data === undefined && dashboard.isFetching) fetchNote = "불러오는 중";
  else if (dashboard.isFetching) fetchNote = "새로고침 중, 기존 화면 유지";
  return (
    <span className="flex items-center gap-2 text-xs text-ink-3">
      <StatusDot state={state} />
      <span>
        기준 <b className="num font-semibold text-ink-2">{at === null ? "-" : shortStamp(at)}</b>
      </span>
      {DOT_TAG[state] ? <span className="hidden sm:inline">{DOT_TAG[state]}</span> : null}
      {fetchNote ? <span className="hidden sm:inline">{fetchNote}</span> : null}
    </span>
  );
}

export function TopBar() {
  const mobile = useIsMobile();
  const username = useMe().data?.username ?? "";

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-3">
      <span className="hidden text-xs font-extrabold tracking-[.14em] text-ink-3 sm:inline">INTERX</span>
      <h1 className="text-base font-semibold">Jira와 Smartsheet 사용 현황</h1>
      <div className="ml-auto flex items-center gap-1">
        <Status />
        {mobile ? (
          <MenuButton label="⋯" ariaLabel="더보기">
            <RefreshButton />
            <ReportButton />
            <TvLink />
            <ThemeToggle withLabel />
            <span className="px-3 py-1 text-xs text-ink-3">{username}</span>
            <AccountItems />
          </MenuButton>
        ) : (
          <>
            <RefreshButton />
            <ReportButton />
            <TvLink />
            <ThemeToggle />
            <MenuButton label={username}>
              <AccountItems />
            </MenuButton>
          </>
        )}
      </div>
    </div>
  );
}
