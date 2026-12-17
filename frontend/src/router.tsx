import { Navigate, Outlet, type RouteObject } from "react-router-dom";
import { AuthProvider } from "./auth/AuthProvider";
import { RequireViewer } from "./auth/RequireViewer";
import { AppShell } from "./components/AppShell";
import { LoginPage } from "./pages/LoginPage";
import { OverviewPage } from "./pages/OverviewPage";
import { PasswordPage } from "./pages/PasswordPage";
import {
  AccountsScreen,
  ActivityScreen,
  CriteriaScreen,
  PeopleScreen,
} from "./pages/screens";

export const routes: RouteObject[] = [
  {
    element: (
      <AuthProvider>
        <Outlet />
      </AuthProvider>
    ),
    children: [
      { path: "/login", element: <LoginPage /> },
      { path: "/password", element: <PasswordPage /> },
      {
        element: <RequireViewer />,
        children: [
          {
            element: <AppShell />,
            children: [
              { path: "/", element: <OverviewPage /> },
              { path: "/people", element: <PeopleScreen /> },
              { path: "/activity", element: <ActivityScreen /> },
              { path: "/criteria", element: <CriteriaScreen /> },
              { path: "/accounts", element: <AccountsScreen /> },
            ],
          },
        ],
      },
      { path: "*", element: <Navigate to="/" replace /> },
    ],
  },
];
