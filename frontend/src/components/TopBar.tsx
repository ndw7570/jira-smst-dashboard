import { useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../auth/AuthProvider";
import { useMe } from "../auth/useMe";
import { chooseTheme, currentTheme } from "../theme";
import styles from "./TopBar.module.css";

interface TopBarProps {
  mobile: boolean;
}

function toggleTheme() {
  chooseTheme(currentTheme() === "dark" ? "light" : "dark");
}

function Actions() {
  return (
    <>
      <button type="button" className={styles.btn} disabled>
        새로고침
      </button>
      <button type="button" className={styles.btn} disabled>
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

export function TopBar({ mobile }: TopBarProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const username = useMe().data?.username ?? "";

  return (
    <header className={styles.top}>
      {mobile ? null : <span className={styles.brand}>INTERX</span>}
      <h1 className={styles.title}>Jira · Smartsheet 사용률 현황</h1>
      <span className={styles.status}>
        <span className={styles.dot} aria-hidden="true" />
        <span>기준 시각 -</span>
      </span>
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
