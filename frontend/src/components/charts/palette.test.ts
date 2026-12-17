import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { DARK, LIGHT, type ChartPalette } from "./palette";

const css = readFileSync(resolve(import.meta.dirname, "../../styles/tokens.css"), "utf8").replace(/\r\n/g, "\n");

const SHARED = ["ink2", "mist", "card", "line", "jira", "smartsheet", "aux"] as const;

function block(selector: string): Record<string, string> {
  const start = css.indexOf(selector);
  if (start < 0) throw new Error(`tokens.css has no ${selector} block`);
  const body = css.slice(css.indexOf("{", start) + 1, css.indexOf("}", start));
  return Object.fromEntries([...body.matchAll(/--([\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim().toLowerCase()]));
}

describe("chart palette matches the CSS tokens", () => {
  it.each([
    ["light", ':root,\n[data-theme="light"]', LIGHT],
    ["dark", '[data-theme="dark"]', DARK],
  ] as [string, string, ChartPalette][])("%s", (_name, selector, palette) => {
    const tokens = block(selector);
    SHARED.forEach((key) => expect([key, tokens[key]]).toEqual([key, palette[key]]));
  });
});
