import { Navigate, Outlet, useLocation } from "react-router-dom";
import { hasSession } from "../api/client";
import { NoAccessPage } from "../pages/NoAccessPage";
import { apiErrorLines } from "./messages";
import { useMe, viewerTiers } from "./useMe";

export function RequireViewer() {
  const location = useLocation();
  const session = hasSession();
  const me = useMe();

  if (!session) return <Navigate to="/login" replace state={{ from: location }} />;
  if (me.isPending) return <p role="status">불러오는 중</p>;
  if (me.isError) return <p role="alert">{apiErrorLines(me.error).join(" ")}</p>;
  if (me.data.must_change_password) return <Navigate to="/password" replace state={{ from: location }} />;
  if (!viewerTiers.includes(me.data.tier)) return <NoAccessPage />;
  return <Outlet />;
}
