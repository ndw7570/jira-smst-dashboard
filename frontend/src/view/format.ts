export const DAY = 864e5;

export const fmt = (n: number | null | undefined): string => Number(n || 0).toLocaleString("ko-KR");

export const pct = (a: number, b: number): number => (b ? Math.round((a / b) * 100) : 0);

const pad = (n: number): string => String(n).padStart(2, "0");

export const dk = (ms: number): string => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

export const formatStamp = (ms: number): string => {
  const d = new Date(ms);
  return `${dk(ms)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

export type LastText = { date: string; ago: string; empty: boolean };

export function fmtLast(ms: number | null, now: number): LastText {
  if (!ms) return { date: "30일 이상", ago: "", empty: true };
  const days = Math.floor((now - ms) / DAY);
  return { date: dk(ms), ago: days <= 0 ? "오늘" : `${days}일 전`, empty: false };
}

export const LABEL_MAX = 14;

export const cutLabel = (t: string): string => (t.length > LABEL_MAX ? `${t.slice(0, LABEL_MAX - 1)}…` : t);

export type TipEntry = { name: string; n: number };

export function tipList(head: string, label: string, entries: TipEntry[], unit: string): string[] {
  const sorted = entries.slice().sort((x, y) => y.n - x.n || String(x.name).localeCompare(String(y.name), "ko"));
  const lines = [head, `${label} ${fmt(sorted.length)}명`];
  const shown = sorted.slice(0, 15).map((v) => `${v.name} ${fmt(v.n)}${unit}`);
  for (let i = 0; i < shown.length; i += 3) lines.push(`  ${shown.slice(i, i + 3).join(" · ")}`);
  if (sorted.length > 15) lines.push(`  외 ${fmt(sorted.length - 15)}명`);
  return lines;
}

export type SheetCategory = "todo" | "prog" | "done" | "hold" | "other";

export const SHEET_CATEGORY_LABEL: Record<SheetCategory, string> = {
  todo: "할 일",
  prog: "진행 중",
  done: "완료",
  hold: "보류",
  other: "기타",
};

export function ssCat(value: string | null | undefined): SheetCategory {
  const s = String(value || "").toLowerCase().trim();
  if (!s) return "other";
  if (["not started", "할 일", "해야 할 일", "backlog", "대기", "미착수"].includes(s)) return "todo";
  if (["in progress", "진행 중", "진행중", "처리 중", "검토 중"].includes(s)) return "prog";
  if (["complete", "completed", "done", "완료", "closed"].includes(s)) return "done";
  if (["on hold", "보류", "blocked", "지연"].includes(s)) return "hold";
  return "other";
}
