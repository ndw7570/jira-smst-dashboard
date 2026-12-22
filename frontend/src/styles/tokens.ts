export const tokensVersion = "0.0.2";

export type ThemeName = "light" | "dark" | "tv";

export type ColorToken =
  | "backdrop"
  | "page"
  | "surface"
  | "surface2"
  | "line"
  | "lineStrong"
  | "ink"
  | "ink2"
  | "ink3"
  | "inkFaint"
  | "accent"
  | "accentHover"
  | "onAccent"
  | "focus"
  | "jira"
  | "jira1"
  | "jira3"
  | "jiraSoft"
  | "jiraSoftInk"
  | "ss"
  | "ss1"
  | "ss3"
  | "ssSoft"
  | "ssSoftInk"
  | "act"
  | "idle"
  | "other"
  | "track"
  | "money"
  | "ok"
  | "okSoft"
  | "okInk"
  | "onOk"
  | "warn"
  | "warnSoft"
  | "warnInk"
  | "bad"
  | "badSoft"
  | "badInk"
  | "heat1"
  | "heat2"
  | "heat3"
  | "heat4"
  | "heat5"
  | "scrim";

export const palette: Record<ThemeName, Record<ColorToken, string>> = {
  light: {
    backdrop: "#F9FAFB",
    page: "#F9FAFB",
    surface: "#FFFFFF",
    surface2: "#F3F4F6",
    line: "#E5E7EB",
    lineStrong: "#D1D5DB",
    ink: "#111827",
    ink2: "#374151",
    ink3: "#6B7280",
    inkFaint: "#9CA3AF",
    accent: "#2563EB",
    accentHover: "#1E40AF",
    onAccent: "#FFFFFF",
    focus: "#2A78D6",
    jira: "#2A78D6",
    jira1: "#86B6EF",
    jira3: "#184F95",
    jiraSoft: "#DBEAFE",
    jiraSoftInk: "#1E40AF",
    ss: "#EB6834",
    ss1: "#F2966F",
    ss3: "#A8411A",
    ssSoft: "#FFEDD5",
    ssSoftInk: "#9A3412",
    act: "#0CA30C",
    idle: "#D03B3B",
    other: "#C9D0D8",
    track: "#E5E7EB",
    money: "#7C3AED",
    ok: "#047857",
    okSoft: "#ECFDF5",
    okInk: "#065F46",
    onOk: "#FFFFFF",
    warn: "#CA8A04",
    warnSoft: "#FEFCE8",
    warnInk: "#713F12",
    bad: "#DC2626",
    badSoft: "#FEF2F2",
    badInk: "#991B1B",
    heat1: "#F87171",
    heat2: "#E03A3A",
    heat3: "#B91C1C",
    heat4: "#8F1A1A",
    heat5: "#651414",
    scrim: "rgba(0, 0, 0, 0.4)",
  },
  dark: {
    backdrop: "#030712",
    page: "#030712",
    surface: "#111827",
    surface2: "#1F2937",
    line: "#1F2937",
    lineStrong: "#374151",
    ink: "#F9FAFB",
    ink2: "#D1D5DB",
    ink3: "#9CA3AF",
    inkFaint: "#4B5563",
    accent: "#1F5AA8",
    accentHover: "#184F95",
    onAccent: "#FFFFFF",
    focus: "#3987E5",
    jira: "#3987E5",
    jira1: "#1F5AA8",
    jira3: "#8DBDF3",
    jiraSoft: "rgba(96, 165, 250, 0.15)",
    jiraSoftInk: "#93C5FD",
    ss: "#D95926",
    ss1: "#A3431B",
    ss3: "#F39A74",
    ssSoft: "rgba(251, 146, 60, 0.15)",
    ssSoftInk: "#FDBA74",
    act: "#22B322",
    idle: "#E05252",
    other: "#6B7280",
    track: "#1F2937",
    money: "#8B5CF6",
    ok: "#34D399",
    okSoft: "rgba(52, 211, 153, 0.1)",
    okInk: "#6EE7B7",
    onOk: "#052E16",
    warn: "#FACC15",
    warnSoft: "rgba(250, 204, 21, 0.1)",
    warnInk: "#FDE047",
    bad: "#F87171",
    badSoft: "rgba(248, 113, 113, 0.1)",
    badInk: "#FCA5A5",
    heat1: "#B91C1C",
    heat2: "#DC2626",
    heat3: "#F87171",
    heat4: "#FCA5A5",
    heat5: "#FEE2E2",
    scrim: "rgba(0, 0, 0, 0.6)",
  },
  tv: {
    backdrop: "#0B0F19",
    page: "#111827",
    surface: "#1F2937",
    surface2: "#374151",
    line: "#374151",
    lineStrong: "#4B5563",
    ink: "#F3F4F6",
    ink2: "#D1D5DB",
    ink3: "#9CA3AF",
    inkFaint: "#6B7280",
    accent: "#2563EB",
    accentHover: "#1E3A8A",
    onAccent: "#FFFFFF",
    focus: "#93C5FD",
    jira: "#3B82F6",
    jira1: "#1D4ED8",
    jira3: "#93C5FD",
    jiraSoft: "#1E3A8A",
    jiraSoftInk: "#BFDBFE",
    ss: "#EA580C",
    ss1: "#C2410C",
    ss3: "#FDBA74",
    ssSoft: "#7C2D12",
    ssSoftInk: "#FED7AA",
    act: "#22C55E",
    idle: "#EF4444",
    other: "#4B5563",
    track: "#374151",
    money: "#8B5CF6",
    ok: "#22C55E",
    okSoft: "#14532D",
    okInk: "#86EFAC",
    onOk: "#052E16",
    warn: "#F59E0B",
    warnSoft: "#78350F",
    warnInk: "#FDE68A",
    bad: "#EF4444",
    badSoft: "#7F1D1D",
    badInk: "#FCA5A5",
    heat1: "#B91C1C",
    heat2: "#DC2626",
    heat3: "#F87171",
    heat4: "#FCA5A5",
    heat5: "#FEE2E2",
    scrim: "rgba(0, 0, 0, 0.6)",
  },
};

export const color: Record<ColorToken, string> = {
  backdrop: "var(--color-backdrop)",
  page: "var(--color-page)",
  surface: "var(--color-surface)",
  surface2: "var(--color-surface-2)",
  line: "var(--color-line)",
  lineStrong: "var(--color-line-strong)",
  ink: "var(--color-ink)",
  ink2: "var(--color-ink-2)",
  ink3: "var(--color-ink-3)",
  inkFaint: "var(--color-ink-faint)",
  accent: "var(--color-accent)",
  accentHover: "var(--color-accent-hover)",
  onAccent: "var(--color-on-accent)",
  focus: "var(--color-focus)",
  jira: "var(--color-jira)",
  jira1: "var(--color-jira-1)",
  jira3: "var(--color-jira-3)",
  jiraSoft: "var(--color-jira-soft)",
  jiraSoftInk: "var(--color-jira-soft-ink)",
  ss: "var(--color-ss)",
  ss1: "var(--color-ss-1)",
  ss3: "var(--color-ss-3)",
  ssSoft: "var(--color-ss-soft)",
  ssSoftInk: "var(--color-ss-soft-ink)",
  act: "var(--color-act)",
  idle: "var(--color-idle)",
  other: "var(--color-other)",
  track: "var(--color-track)",
  money: "var(--color-money)",
  ok: "var(--color-ok)",
  okSoft: "var(--color-ok-soft)",
  okInk: "var(--color-ok-ink)",
  onOk: "var(--color-on-ok)",
  warn: "var(--color-warn)",
  warnSoft: "var(--color-warn-soft)",
  warnInk: "var(--color-warn-ink)",
  bad: "var(--color-bad)",
  badSoft: "var(--color-bad-soft)",
  badInk: "var(--color-bad-ink)",
  heat1: "var(--color-heat-1)",
  heat2: "var(--color-heat-2)",
  heat3: "var(--color-heat-3)",
  heat4: "var(--color-heat-4)",
  heat5: "var(--color-heat-5)",
  scrim: "var(--color-scrim)",
};

export const font = {"fontSans": "\"Pretendard Variable\", Pretendard, system-ui, sans-serif", "fontMono": "\"JetBrains Mono\", ui-monospace, monospace"} as const;

export const tv = {"stageWidth": 1920, "stageHeight": 1080, "safe": 48, "rotateMs": 30000, "refreshMs": 60000, "staleMs": 180000, "rotation": {"label": 28, "body": 32, "title": 36, "sub": 44, "big": 88}, "all": {"label": 22, "body": 24, "title": 28, "mid": 32, "big": 54}, "minFont": {"rotation": 28, "all": 22}, "markMin": 4} as const;

export const breakpoint = {"md": 768, "lg": 1024} as const;

export const chart = {"lineWidth": 2, "markRadius": 4, "segmentGap": 2, "labelMaxChars": 14} as const;
