import type { JiraPerson, Person, R, SmartsheetPerson, Status } from "../api/types";
import { fmt, fmtLast, type LastText } from "./format";

export const FILTERS = ["all", "none", "low", "act"] as const;
export type Filter = (typeof FILTERS)[number];

export const SORT_KEYS = ["name", "jst", "jlast", "jsp", "sst", "slast", "ssp"] as const;
export type SortKey = (typeof SORT_KEYS)[number];
export type PeopleSort = { k: SortKey; dir: 1 | -1 };

export type PeopleView = { f: string; q: string; sort: PeopleSort | null };

export type FilterCounts = Record<Filter, number>;

export type ToolCell = {
  st: Status;
  last: LastText;
  spCount: number;
  spTitle: string;
  pending: boolean;
};

export type DetailBlock = { items: { name: string; text: string }[]; empty: string | null };

export type Row = {
  key: string;
  name: string;
  emailId: string;
  j: ToolCell | null;
  s: ToolCell | null;
  detail: { j: DetailBlock; s: DetailBlock };
};

const rank: Record<Status, number> = { none: 0, low: 1, act: 2 };

const byName = (a: Person, b: Person) => String(a.name).localeCompare(String(b.name), "ko");

const worst = (p: Person) => Math.min(p.j ? rank[p.j.st] : 3, p.s ? rank[p.s.st] : 3);

function ordered(r: R): Person[] {
  return r.persons.slice().sort((a, b) => worst(a) - worst(b) || byName(a, b));
}

const hasState = (p: Person, k: Status) => p.j?.st === k || p.s?.st === k;

export function filterCounts(r: R): FilterCounts {
  const list = r.persons;
  return {
    all: list.length,
    none: list.filter((p) => hasState(p, "none")).length,
    low: list.filter((p) => hasState(p, "low")).length,
    act: list.filter((p) => hasState(p, "act")).length,
  };
}

const sortValue: Record<SortKey, (p: Person) => string | number | null> = {
  name: (p) => p.name,
  jst: (p) => (p.j ? rank[p.j.st] : null),
  jlast: (p) => (p.j ? p.j.last || 0 : null),
  jsp: (p) => (p.j ? p.j.sp.length : null),
  sst: (p) => (p.s ? rank[p.s.st] : null),
  slast: (p) => (p.s ? p.s.last || 0 : null),
  ssp: (p) => (p.s ? (p.s.pending ? -1 : p.s.sp.length) : null),
};

function sortRows(rows: Person[], sort: PeopleSort | null): Person[] {
  if (!sort || !sortValue[sort.k]) return rows;
  const f = sortValue[sort.k];
  return rows.slice().sort((a, b) => {
    const x = f(a);
    const y = f(b);
    if (!(x == null && y == null)) {
      if (x == null) return 1;
      if (y == null) return -1;
      const c = sort.k === "name" ? String(x).localeCompare(String(y), "ko") : (x as number) - (y as number);
      if (c) return c * sort.dir;
    }
    return byName(a, b);
  });
}

const keyOf = (p: Person) => p.email || `n:${p.name}`;

function cell(t: JiraPerson | SmartsheetPerson | null, now: number): ToolCell | null {
  if (!t) return null;
  return {
    st: t.st,
    last: fmtLast(t.last, now),
    spCount: t.sp.length,
    spTitle: t.sp.join(", "),
    pending: "pending" in t ? !!t.pending : false,
  };
}

const joined = (parts: string[]) => parts.filter(Boolean).join(" · ");

function jiraDetail(j: JiraPerson | null): DetailBlock {
  if (!j) return { items: [], empty: "라이선스 미보유" };
  if (!j.proj.length) return { items: [], empty: "최근 30일 담당 · 등록 작업 미발생" };
  return {
    items: j.proj.map(([name, c]) => ({
      name,
      text: joined([c.a ? `담당 ${fmt(c.a)}` : "", c.r ? `등록 ${fmt(c.r)}` : "", c.u ? `직접 수정 ${fmt(c.u)}` : ""]),
    })),
    empty: null,
  };
}

function sheetDetail(s: SmartsheetPerson | null): DetailBlock {
  if (!s) return { items: [], empty: "라이선스 미보유" };
  if (!s.mod.length)
    return {
      items: [],
      empty:
        s.st !== "none"
          ? "「최근 30일 수정 행」 보고서 범위 밖 활동만 기록됨(시트명 확인 불가)"
          : "최근 30일 수정 미발생",
    };
  return {
    items: s.mod.map(([name, c]) => ({
      name,
      text: joined([c.m ? `수정 ${fmt(c.m)}행` : "", c.c ? `작성 ${fmt(c.c)}행` : ""]),
    })),
    empty: null,
  };
}

export function peopleRows(r: R, view: PeopleView): Row[] {
  const f = (FILTERS as readonly string[]).includes(view.f) ? view.f : "all";
  const q = view.q.trim().toLowerCase();
  const picked = ordered(r).filter(
    (p) =>
      (f === "all" || p.j?.st === f || p.s?.st === f) &&
      (!q || String(p.name).toLowerCase().includes(q) || String(p.email).includes(q)),
  );
  return sortRows(picked, view.sort).map((p) => ({
    key: keyOf(p),
    name: p.name,
    emailId: p.email ? p.email.split("@")[0] : "",
    j: cell(p.j, r.now),
    s: cell(p.s, r.now),
    detail: { j: jiraDetail(p.j), s: sheetDetail(p.s) },
  }));
}
