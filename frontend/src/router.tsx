import { Navigate, Outlet, type RouteObject } from "react-router-dom";
import { AuthProvider } from "./auth/AuthProvider";
import { RequireViewer } from "./auth/RequireViewer";
import { AppShell } from "./components/AppShell";
import { ActivityPage } from "./pages/ActivityPage";
import { CriteriaPage } from "./pages/CriteriaPage";
import { LoginPage } from "./pages/LoginPage";
import { OverviewPage } from "./pages/OverviewPage";
import { PasswordPage } from "./pages/PasswordPage";
import { PeoplePage } from "./pages/PeoplePage";
import { AccountsScreen } from "./pages/screens";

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
              { path: "/people", element: <PeoplePage /> },
              { path: "/activity", element: <ActivityPage /> },
              { path: "/criteria", element: <CriteriaPage /> },
              { path: "/accounts", element: <AccountsScreen /> },
            ],
          },
        ],
      },
      { path: "*", element: <Navigate to="/" replace /> },
    ],
  },
];
