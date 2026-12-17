import { Navigate, Outlet, useLocation } from "react-router-dom";
import { hasSession } from "../api/client";
import { NoAccessPage } from "../pages/NoAccessPage";
import styles from "../pages/AuthPage.module.css";
import { useAuth } from "./AuthProvider";
import { apiErrorLines } from "./messages";
import { useMe, viewerTiers } from "./useMe";

function MeFailed({ lines, retrying, onRetry }: { lines: string[]; retrying: boolean; onRetry: () => void }) {
  const { signOut } = useAuth();
  return (
    <div className={styles.page}>
      <section className={styles.card}>
        <p role="alert" className={styles.error}>
          {lines.join(" ")}
        </p>
        <div className={styles.actions}>
          <button type="button" className={styles.primary} disabled={retrying} onClick={onRetry}>
            다시 시도
          </button>
          <button type="button" className={styles.secondary} onClick={() => void signOut()}>
            로그아웃
          </button>
        </div>
      </section>
    </div>
  );
}

export function RequireViewer() {
  const location = useLocation();
  const session = hasSession();
  const me = useMe();

  if (!session) return <Navigate to="/login" replace state={{ from: location }} />;
  if (me.isPending) return <p role="status">불러오는 중</p>;
  if (me.isError) {
    return <MeFailed lines={apiErrorLines(me.error)} retrying={me.isFetching} onRetry={() => void me.refetch()} />;
  }
  if (me.data.must_change_password) return <Navigate to="/password" replace state={{ from: location }} />;
  if (!viewerTiers.includes(me.data.tier)) return <NoAccessPage />;
  return <Outlet />;
}
