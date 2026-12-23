import { Navigate, Outlet, type RouteObject } from "react-router-dom";
import { AuthProvider } from "./auth/AuthProvider";
import { RequirePeopleWork } from "./auth/RequirePeopleWork";
import { RequireViewer } from "./auth/RequireViewer";
import { AppShell } from "./components/AppShell";
import { AccountsPage } from "./pages/AccountsPage";
import { ActivityPage } from "./pages/ActivityPage";
import { CriteriaPage } from "./pages/CriteriaPage";
import { LoginPage } from "./pages/LoginPage";
import { OverviewPage } from "./pages/OverviewPage";
import { PasswordPage } from "./pages/PasswordPage";
import { PeoplePage } from "./pages/PeoplePage";
import { PeopleWorkPage } from "./pages/PeopleWorkPage";
import { ProjectsPage } from "./pages/ProjectsPage";
import { PrintPage } from "./pdf/PrintPage";
import { TvPage } from "./tv/TvPage";

export const routes: RouteObject[] = [
  { path: "/tv", element: <TvPage /> },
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
          { path: "/print", element: <PrintPage /> },
          {
            element: <AppShell />,
            children: [
              { path: "/", element: <OverviewPage /> },
              { path: "/people", element: <PeoplePage /> },
              {
                path: "/people-work",
                element: (
                  <RequirePeopleWork>
                    <PeopleWorkPage />
                  </RequirePeopleWork>
                ),
              },
              { path: "/projects", element: <ProjectsPage /> },
              { path: "/activity", element: <ActivityPage /> },
              { path: "/criteria", element: <CriteriaPage /> },
              { path: "/accounts", element: <AccountsPage /> },
            ],
          },
        ],
      },
      { path: "*", element: <Navigate to="/" replace /> },
    ],
  },
];
