import type { R, Tool } from "../api/types";
import { cutLabel, DAY, dk, fmt, SHEET_CATEGORY_LABEL, ssCat, tipList, type SheetCategory, type TipEntry } from "./format";

export type TopItem = { name: string; label: string; n: number; tip: string[] };

export type Trend = { labels: string[]; series: { label: string; data: number[] }[] };

export type StatusKey = SheetCategory;

export type StatusDist = { keys: StatusKey[]; labels: string[]; data: number[]; total: number };

export type StaleSpaces = {
  count: number;
  total: number;
  rows: { name: string; last: number; date: string }[];
  more: number;
};

export type RiskRows = {
  error: string | null;
  count: number;
  sheets: number;
  rows: { t: string; title: string; sh: string; ro: string }[];
  more: number;
};

const TOP = 8;
const SHOWN = 6;

function window30(r: R): string[] {
  const days: string[] = [];
  for (let i = 29; i >= 0; i -= 1) days.push(dk(r.now - i * DAY));
  return days;
}

const dayLabel = (d: string) => d.slice(5).replace("-", "/");

const jiraIssues = (r: R) => (r.J ? r.J.issues.filter((x) => x.u && x.u >= r.T30) : []);

const sheetRows = (r: R) => (r.S ? r.S.rows.filter((row) => row.m && row.m >= r.T30) : []);

function nameByEmail(r: R): Map<string, string> {
  const names = new Map<string, string>();
  r.persons.forEach((p) => {
    if (p.email) names.set(p.email, p.name);
  });
  return names;
}

function bump(map: Map<string, TipEntry>, key: string, name: string) {
  const v = map.get(key) || { name, n: 0 };
  v.n += 1;
  map.set(key, v);
}

function topOf<T extends { n: number }>(groups: Record<string, T>): [string, T][] {
  return Object.entries(groups)
    .sort((a, b) => b[1].n - a[1].n)
    .slice(0, TOP);
}

const groupsOf = <T>(): Record<string, T> => Object.create(null);

export function topProjects(r: R, tool: Tool): TopItem[] | null {
  if (tool === "jira") {
    if (!r.J) return null;
    const spaces = groupsOf<{ n: number; un: number; pp: Map<string, TipEntry> }>();
    jiraIssues(r).forEach((x) => {
      const o = (spaces[x.p] = spaces[x.p] || { n: 0, un: 0, pp: new Map<string, TipEntry>() });
      o.n += 1;
      if (x.a) bump(o.pp, x.a.id, x.a.name || "이름 미확인");
      else o.un += 1;
    });
    return topOf(spaces).map(([name, o]) => ({
      name,
      label: cutLabel(name),
      n: o.n,
      tip: tipList(`${fmt(o.n)}건${o.un ? ` (미배정 ${fmt(o.un)}건)` : ""}`, "담당자", [...o.pp.values()], "건"),
    }));
  }
  const S = r.S;
  if (!S) return null;
  const nameOf = nameByEmail(r);
  const sheets = groupsOf<{ n: number; pp: Map<string, TipEntry> }>();
  sheetRows(r).forEach((row) => {
    const o = (sheets[row.sh] = sheets[row.sh] || { n: 0, pp: new Map<string, TipEntry>() });
    o.n += 1;
    if (row.mb) {
      const nm = nameOf.get(row.mb) || row.mb.split("@")[0];
      bump(o.pp, nm, nm);
    }
  });
  const assigned = new Map<string, Map<string, TipEntry>>();
  if (S.asgOK)
    S.asg.forEach((row) => {
      if (!row.m || row.m < r.T30) return;
      const m = assigned.get(row.sh) || new Map<string, TipEntry>();
      assigned.set(row.sh, m);
      const seen = new Set<string>();
      (row.who || []).forEach((w) => {
        const nm = (w.email && nameOf.get(w.email)) || w.name || (w.email ? w.email.split("@")[0] : "");
        if (!nm || nm.length < 2 || seen.has(nm)) return;
        seen.add(nm);
        bump(m, nm, nm);
      });
    });
  return topOf(sheets).map(([name, o]) => {
    const a = assigned.get(name);
    const head = `${fmt(o.n)}행 수정`;
    return {
      name,
      label: cutLabel(name),
      n: o.n,
      tip: a && a.size ? tipList(head, "담당자", [...a.values()], "건") : tipList(head, "수정자", [...o.pp.values()], "행"),
    };
  });
}

function countByDay(times: number[]): Map<string, number> {
  const counts = new Map<string, number>();
  times.forEach((t) => {
    const k = dk(t);
    counts.set(k, (counts.get(k) || 0) + 1);
  });
  return counts;
}

export function dailyTrend(r: R, tool: Tool): Trend | null {
  const days = window30(r);
  const labels = days.map(dayLabel);
  if (tool === "jira") {
    if (!r.J) return null;
    const JI = jiraIssues(r);
    const created = countByDay(JI.flatMap((x) => (x.c && x.c >= r.T30 ? [x.c] : [])));
    const done = countByDay(JI.flatMap((x) => (x.sc === "done" && x.scd && x.scd >= r.T30 ? [x.scd] : [])));
    return {
      labels,
      series: [
        { label: "생성", data: days.map((d) => created.get(d) || 0) },
        { label: "완료", data: days.map((d) => done.get(d) || 0) },
      ],
    };
  }
  if (!r.S) return null;
  const RS = sheetRows(r);
  const rows = countByDay(RS.map((row) => row.m as number));
  const editors = new Map<string, Set<string>>();
  RS.forEach((row) => {
    const k = dk(row.m as number);
    const set = editors.get(k) || new Set<string>();
    set.add(row.mb);
    editors.set(k, set);
  });
  return {
    labels,
    series: [
      { label: "수정 행", data: days.map((d) => rows.get(d) || 0) },
      { label: "수정자 수", data: days.map((d) => editors.get(d)?.size || 0) },
    ],
  };
}

const JIRA_CATEGORIES: [string, StatusKey][] = [
  ["new", "todo"],
  ["indeterminate", "prog"],
  ["done", "done"],
];

export function statusDist(r: R, tool: Tool): StatusDist | null {
  if (tool === "jira") {
    if (!r.J) return null;
    const JI = jiraIssues(r);
    const data = JIRA_CATEGORIES.map(([sc]) => JI.filter((x) => x.sc === sc).length);
    const keys = JIRA_CATEGORIES.map(([, key]) => key);
    return { keys, labels: keys.map((k) => SHEET_CATEGORY_LABEL[k]), data, total: data.reduce((a, b) => a + b, 0) };
  }
  if (!r.S) return null;
  const counts: Record<SheetCategory, number> = { todo: 0, prog: 0, done: 0, hold: 0, other: 0 };
  sheetRows(r).forEach((row) => {
    counts[ssCat(row.st)] += 1;
  });
  const keys = (Object.keys(counts) as SheetCategory[]).filter((k) => counts[k] > 0);
  const data = keys.map((k) => counts[k]);
  return { keys, labels: keys.map((k) => SHEET_CATEGORY_LABEL[k]), data, total: data.reduce((a, b) => a + b, 0) };
}

export function staleSpaces(r: R): StaleSpaces | null {
  if (!r.J) return null;
  const P = r.J.projects;
  const stale = P.flatMap((p) => (p.total > 0 && p.last && p.last < r.T30 ? [{ name: p.name, last: p.last }] : [])).sort(
    (a, b) => a.last - b.last,
  );
  return {
    count: stale.length,
    total: P.length,
    rows: stale.slice(0, SHOWN).map((p) => ({ ...p, date: dk(p.last) })),
    more: stale.length > SHOWN ? stale.length - SHOWN : 0,
  };
}

export function riskRows(r: R): RiskRows | null {
  if (!r.S) return null;
  const RK = r.S.risk;
  return {
    error: r.S.riskError || null,
    count: RK.length,
    sheets: new Set(sheetRows(r).map((row) => row.sh)).size,
    rows: RK.slice(0, SHOWN).map((row) => ({
      t: row.t || "-",
      title: String(row.desc || row.t || ""),
      sh: row.sh,
      ro: row.ro || "-",
    })),
    more: RK.length > SHOWN ? RK.length - SHOWN : 0,
  };
}
