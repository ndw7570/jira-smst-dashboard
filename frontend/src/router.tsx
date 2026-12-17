import { Navigate, type RouteObject } from "react-router-dom";
import { AppShell } from "./components/AppShell";
import {
  AccountsScreen,
  ActivityScreen,
  CriteriaScreen,
  LoginScreen,
  OverviewScreen,
  PasswordScreen,
  PeopleScreen,
} from "./pages/screens";

export const routes: RouteObject[] = [
  { path: "/login", element: <LoginScreen /> },
  { path: "/password", element: <PasswordScreen /> },
  {
    element: <AppShell />,
    children: [
      { path: "/", element: <OverviewScreen /> },
      { path: "/people", element: <PeopleScreen /> },
      { path: "/activity", element: <ActivityScreen /> },
      { path: "/criteria", element: <CriteriaScreen /> },
      { path: "/accounts", element: <AccountsScreen /> },
    ],
  },
  { path: "*", element: <Navigate to="/" replace /> },
];
