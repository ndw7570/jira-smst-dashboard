export type ReportKind = "summary" | "full";

export const REPORT_KINDS: ReportKind[] = ["summary", "full"];

export const REPORT_KIND_LABEL: Record<ReportKind, string> = { summary: "요약보고", full: "전체" };

export function parseReportKind(value: string | null): ReportKind {
  return value === "summary" ? "summary" : "full";
}
