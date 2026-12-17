import { useState } from "react";
import { Link } from "react-router-dom";
import { DOT_TAG, dotState, referenceTime, useDashboard, useToolStates } from "../api/dashboard";
import { useAuth } from "../auth/AuthProvider";
import { useMe } from "../auth/useMe";
import { chooseTheme, currentTheme } from "../theme";
import { formatStamp } from "../view/format";
import { StatusDot } from "./StatusDot";
import styles from "./TopBar.module.css";

interface TopBarProps {
  mobile: boolean;
}

function toggleTheme() {
  chooseTheme(currentTheme() === "dark" ? "light" : "dark");
}

function Actions() {
  const dashboard = useDashboard();
  const ready = dashboard.data !== undefined;
  return (
    <>
      <button type="button" className={styles.btn} disabled={!ready} onClick={() => void dashboard.refetch()}>
        새로고침
      </button>
      <button type="button" className={styles.btn} disabled={!ready}>
        PDF 저장
      </button>
      <button type="button" className={styles.btn} onClick={toggleTheme}>
        <span aria-hidden="true">◐ </span>테마 바꾸기
      </button>
    </>
  );
}

function AccountItems() {
  const { signOut } = useAuth();
  return (
    <>
      <Link className={styles.btn} to="/password">
        비밀번호 바꾸기
      </Link>
      <button type="button" className={styles.btn} onClick={() => void signOut()}>
        로그아웃
      </button>
    </>
  );
}

function UserMenu({ username }: { username: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={styles.tools}>
      <button type="button" className={styles.btn} aria-expanded={open} onClick={() => setOpen((value) => !value)}>
        {username}
      </button>
      {open ? (
        <div className={styles.menu}>
          <AccountItems />
        </div>
      ) : null}
    </div>
  );
}

function Status() {
  const dashboard = useDashboard();
  const states = useToolStates();
  const state = dotState(states);
  const at = referenceTime(states);
  let fetchNote = "";
  if (dashboard.data === undefined && dashboard.isFetching) fetchNote = "불러오는 중";
  else if (dashboard.isFetching) fetchNote = "새로고침 중 · 기존 화면 유지";
  return (
    <span className={styles.status}>
      <StatusDot state={state} />
      <span>{at === null ? "기준 시각 -" : `기준 시각 ${formatStamp(at)}`}</span>
      {DOT_TAG[state] ? <span className={styles.tag}>{DOT_TAG[state]}</span> : null}
      {fetchNote ? <span className={styles.tag}>{fetchNote}</span> : null}
    </span>
  );
}

export function TopBar({ mobile }: TopBarProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const username = useMe().data?.username ?? "";

  return (
    <header className={styles.top}>
      {mobile ? null : <span className={styles.brand}>INTERX</span>}
      <h1 className={styles.title}>Jira · Smartsheet 사용률 현황</h1>
      <Status />
      {mobile ? (
        <div className={styles.tools}>
          <button
            type="button"
            className={styles.btn}
            aria-label="더보기"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((open) => !open)}
          >
            ⋯
          </button>
          {menuOpen ? (
            <div className={styles.menu}>
              <Actions />
              <span className={styles.user}>{username}</span>
              <AccountItems />
            </div>
          ) : null}
        </div>
      ) : (
        <div className={styles.tools}>
          <Actions />
          <UserMenu username={username} />
        </div>
      )}
    </header>
  );
}
