import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, beforeEach, vi } from "vitest";
import { clearTokens, setAuthHandlers } from "../api/client";
import { stubChartDom } from "./chartDom";
import { server } from "./server";

beforeAll(() => server.listen({ onUnhandledFrame: "error" }));

beforeEach(() => stubChartDom());

afterEach(() => {
  cleanup();
  server.resetHandlers();
  clearTokens();
  setAuthHandlers(null);
  vi.unstubAllEnvs();
  localStorage.clear();
  sessionStorage.clear();
  document.querySelectorAll("script").forEach((node) => node.remove());
  document.documentElement.removeAttribute("data-theme");
});

afterAll(() => server.close());
