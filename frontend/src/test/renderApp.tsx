import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react";
import { RouterProvider, createMemoryRouter } from "react-router-dom";
import { refreshKey } from "../api/client";
import { routes } from "../router";
import { setViewport } from "./viewport";

export function renderApp(path: string, width = 1440, { reducedMotion = false }: { reducedMotion?: boolean } = {}) {
  setViewport(width, { reducedMotion });
  sessionStorage.setItem(refreshKey, "r0");
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return router;
}
