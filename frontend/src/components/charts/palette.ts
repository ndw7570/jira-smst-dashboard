import type { Tool } from "../../api/types";
import type { StatusKey } from "../../view/activity";
import type { Theme } from "../../theme";

type Stage = "todo" | "prog" | "done";

export type ChartPalette = {
  ink2: string;
  mist: string;
  card: string;
  line: string;
  jira: string;
  smartsheet: string;
  aux: string;
  ramp: Record<Tool, Record<Stage, string>>;
  grey: Record<"hold" | "other", string>;
};

export const LIGHT: ChartPalette = {
  ink2: "#52514e",
  mist: "#eef1f4",
  card: "#ffffff",
  line: "#d8dde3",
  jira: "#2a78d6",
  smartsheet: "#eb6834",
  aux: "#1baf7a",
  ramp: {
    jira: { todo: "#86b6ef", prog: "#2a78d6", done: "#104281" },
    smartsheet: { todo: "#f09a6e", prog: "#eb6834", done: "#a8401a" },
  },
  grey: { other: "#b5b4af", hold: "#7a7974" },
};

export const DARK: ChartPalette = {
  ink2: "#a9b0b8",
  mist: "#111418",
  card: "#1a1e24",
  line: "#2a3038",
  jira: "#3987e5",
  smartsheet: "#d95926",
  aux: "#199e70",
  ramp: {
    jira: { todo: "#184f95", prog: "#3987e5", done: "#9ec5f4" },
    smartsheet: { todo: "#8a3a17", prog: "#d95926", done: "#f5a77f" },
  },
  grey: { other: "#55544f", hold: "#8c8b86" },
};

export const paletteFor = (theme: Theme): ChartPalette => (theme === "dark" ? DARK : LIGHT);

export function stageColor(palette: ChartPalette, tool: Tool, key: StatusKey): string {
  if (key === "hold" || key === "other") return palette.grey[key];
  return palette.ramp[tool][key];
}
