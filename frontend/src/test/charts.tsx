import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { http } from "msw";
import { RouterProvider, createMemoryRouter } from "react-router-dom";
import { refreshKey } from "../api/client";
import type { R } from "../api/types";
import { routes } from "../router";
import { ok, server } from "./server";
import { setViewport } from "./viewport";

export type TooltipItem = { dataIndex: number; label?: string; raw?: number };

export type CapturedChart = {
  kind: string;
  type?: string;
  data: { labels: string[]; datasets: Record<string, unknown>[] };
  options: {
    indexAxis?: string;
    plugins: {
      legend?: { display?: boolean };
      tooltip: {
        enabled?: boolean;
        external?: (context: unknown) => void;
        callbacks?: {
          title?: (items: TooltipItem[]) => string;
          label?: (item: TooltipItem) => string | string[];
        };
      };
    };
  };
};

export const golden: R = JSON.parse(
  readFileSync(resolve(import.meta.dirname, "../../../backend/usage/tests/golden/expected.json"), "utf8"),
);

export const expectedView = JSON.parse(
  readFileSync(resolve(import.meta.dirname, "../../test/golden/expected_view.json"), "utf8"),
);

const healthy = { at: golden.now - 60_000, error: null, stale: null, last_run: null };

export function serveDashboard(r: R, overrides: { J?: object; S?: object } = {}) {
  const body = {
    R: r,
    J: { ...healthy, ...overrides.J },
    S: { ...healthy, ...overrides.S },
    site: { jira: "interx-jira", smartsheet: "INTERX 플랜" },
  };
  server.use(
    http.get("*/api/usage/dashboard/", () => ok(body)),
    http.get("*/api/usage/status/", () => ok({ J: body.J, S: body.S })),
  );
}

export function renderApp(path: string, width = 1440) {
  setViewport(width);
  sessionStorage.setItem(refreshKey, "r0");
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return router;
}
