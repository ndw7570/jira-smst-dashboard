import { Navigate, Outlet, useLocation } from "react-router-dom";
import { hasSession } from "../api/client";
import { NoAccessPage } from "../pages/NoAccessPage";
import { AlertBox, AuthLayout } from "../components/AuthLayout";
import { Button } from "../components/ui/Button";
import { useAuth } from "./AuthProvider";
import { apiErrorLines } from "./messages";
import { useMe, viewerTiers } from "./useMe";

function MeFailed({ lines, retrying, onRetry }: { lines: string[]; retrying: boolean; onRetry: () => void }) {
  const { signOut } = useAuth();
  return (
    <AuthLayout>
      <AlertBox>{lines.join(" ")}</AlertBox>
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" disabled={retrying} onClick={onRetry}>
          다시 시도
        </Button>
        <Button onClick={() => void signOut()}>로그아웃</Button>
      </div>
    </AuthLayout>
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
