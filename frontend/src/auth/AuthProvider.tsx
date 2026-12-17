import { useQueryClient } from "@tanstack/react-query";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, type ReactNode } from "react";
import { useLocation, useNavigate, type Location } from "react-router-dom";
import { api, clearTokens, setAuthHandlers, setTokens, storedRefresh, type Tokens } from "../api/client";

export interface FromState {
  from?: Location;
}

interface AuthActions {
  signIn: (tokens: Tokens) => void;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthActions | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const here = useRef(location);

  useEffect(() => {
    here.current = location;
  }, [location]);

  useEffect(() => {
    setAuthHandlers({
      onSessionLost: () => {
        queryClient.clear();
        navigate("/login", { replace: true, state: { from: here.current } satisfies FromState });
      },
      onPasswordRequired: () => {
        navigate("/password", { state: { from: here.current } satisfies FromState });
      },
    });
    return () => setAuthHandlers(null);
  }, [navigate, queryClient]);

  const signIn = useCallback(
    (tokens: Tokens) => {
      setTokens(tokens);
      queryClient.clear();
    },
    [queryClient],
  );

  const signOut = useCallback(async () => {
    const refresh = storedRefresh();
    if (refresh !== null) {
      await api.post("/users/auth/logout/", { refresh }).catch((error: unknown) => {
        console.error("로그아웃 요청이 실패해 이 브라우저의 토큰만 지웁니다", error);
      });
    }
    clearTokens();
    queryClient.clear();
    navigate("/login", { replace: true });
  }, [navigate, queryClient]);

  const actions = useMemo(() => ({ signIn, signOut }), [signIn, signOut]);
  return <AuthContext.Provider value={actions}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const actions = useContext(AuthContext);
  if (actions === null) throw new Error("useAuth must be used inside AuthProvider");
  return actions;
}

export function returnPath(state: unknown) {
  const from = (state as FromState | null)?.from;
  if (!from || from.pathname === "/login" || from.pathname === "/password") return "/";
  return `${from.pathname}${from.search}${from.hash}`;
}
