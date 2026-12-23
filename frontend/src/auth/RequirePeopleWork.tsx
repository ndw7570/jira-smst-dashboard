import type { ReactNode } from "react";
import { Navigate } from "react-router-dom";
import { useShowsPeopleWork } from "./useMe";

export function RequirePeopleWork({ children }: { children: ReactNode }) {
  const shows = useShowsPeopleWork();
  if (!shows) return <Navigate to="/" replace />;
  return children;
}
