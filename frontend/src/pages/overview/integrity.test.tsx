import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http } from "msw";
import { describe, expect, it } from "vitest";
import type { Dashboard, Person, Tool } from "../../api/dashboard";
import { renderApp } from "../../test/renderApp";
import fixtureText from "../../test/fixtures/integrity-dashboard.json?raw";
import { ok, server } from "../../test/server";

interface Fixture {
  seed: number;
  today: string;
  current: Dashboard;
  prev: Dashboard;
}

const fixture: Fixture = JSON.parse(fixtureText);
const { current, prev } = fixture;
const PERIOD = `from=${current.period.from}&to=${current.period.to}`;
const DAYS = current.period.days;
const MERGED_JIRA_PERSONS = 2;

type Key = "jira" | "smartsheet";
const KEYS: Key[] = ["jira", "smartsheet"];
const NAME: Record<Key, string> = { jira: "Jira", smartsheet: "Smartsheet" };

function serveFixture() {
  server.use(
    http.get("*/api/usage/dashboard/", ({ request }) => {
      const from = new URL(request.url).searchParams.get("from");
      if (from === current.period.from) return ok(current);
      if (from === current.prev.from) return ok(prev);
      throw new Error(`integrity fixture has no dashboard for from=${from}`);
    }),
  );
}

const num = (value: number) => value.toLocaleString("ko-KR");
const halfUp = (part: number, whole: number) => (whole === 0 ? 0 : Math.floor((2 * part + whole) / (2 * whole)));
const tool = (data: Dashboard, key: Key): Tool => {
  const found = data.tools[key];
  if (found === null) throw new Error(`fixture tool ${key} is null`);
  return found;
};
const sum = (data: Dashboard, pick: (t: Tool) => number) => KEYS.reduce((total, key) => total + pick(tool(data, key)), 0);

function kpis(data: Dashboard) {
  const accounts = sum(data, (t) => t.accounts);
  const used = sum(data, (t) => t.used);
  return {
    accounts,
    used,
    unused: sum(data, (t) => t.unused),
    rate: halfUp(used * 100, accounts),
    items: sum(data, (t) => t.items),
    perPerson: halfUp(sum(data, (t) => t.account_items), used),
  };
}

function deltaText(diff: number, unit: string) {
  if (diff === 0) return "직전과 같음";
  return `${diff > 0 ? "▲" : "▼"} ${num(Math.abs(diff))}${unit}`;
}

const region = (name: string) => screen.findByRole("region", { name });

async function bodyRowCount(tableName?: string) {
  const table = tableName ? await screen.findByRole("table", { name: tableName }) : await screen.findByRole("table");
  const groups = within(table).getAllByRole("rowgroup");
  const rows = within(groups[groups.length - 1]).getAllByRole("row");
  const empty = rows.length === 1 && /해당 (인원 )?없음/.test(rows[0].textContent ?? "");
  return empty ? 0 : rows.length;
}

const usedIn = (person: Person, key: "j" | "s") => person[key]?.used === true;

function crossByHand(persons: Person[]) {
  const counts = { both: 0, jira: 0, smartsheet: 0, none: 0 };
  persons.forEach((person) => {
    const j = usedIn(person, "j");
    const s = usedIn(person, "s");
    if (j && s) counts.both += 1;
    else if (j) counts.jira += 1;
    else if (s) counts.smartsheet += 1;
    else counts.none += 1;
  });
  return counts;
}

const dayNumber = (day: string) => Date.UTC(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8, 10)) / 86_400_000;

describe("integrity I20 number cards on the big synthetic set", () => {
  it("I20 cards are sums of both tools, compare rows are each tool value, deltas are current minus previous", async () => {
    serveFixture();
    renderApp(`/?${PERIOD}`);
    const now = kpis(current);
    const before = kpis(prev);
    const line = (diff: number, unit: string) => (diff === 0 ? "직전과 같음" : `${deltaText(diff, unit)} (직전 ${DAYS}일)`);

    const accounts = await region("계정 · 두 도구");
    expect(accounts).toHaveTextContent(`${num(now.accounts)}사용 ${num(now.used)} · 미사용 ${num(now.unused)}`);
    const rate = await region("사용률");
    await waitFor(() => expect(rate).toHaveTextContent(`${now.rate}%${line(now.rate - before.rate, "%p")}`));
    expect(await region("활동 건수")).toHaveTextContent(`${num(now.items)}${line(now.items - before.items, "")}`);
    expect(await region("1인당 활동")).toHaveTextContent(
      `${num(now.perPerson)}건${line(now.perPerson - before.perPerson, "건")}`,
    );

    const groups: { label: string; text: (t: Tool) => string; pick: (t: Tool) => number; unit: string }[] = [
      { label: "계정", text: (t) => num(t.accounts), pick: (t) => t.accounts, unit: "" },
      { label: "사용률", text: (t) => `${num(t.used)}/${num(t.accounts)}`, pick: (t) => halfUp(t.used * 100, t.accounts), unit: "%p" },
      { label: "활동 건수", text: (t) => num(t.items), pick: (t) => t.items, unit: "" },
      { label: "1인당 활동", text: (t) => `${num(t.per_person)}건`, pick: (t) => t.per_person, unit: "건" },
    ];
    for (const group of groups) {
      const strip = screen.getByRole("group", { name: `${group.label} 도구별` });
      for (const key of KEYS) expect(strip).toHaveTextContent(new RegExp(`${NAME[key]} ?${group.text(tool(current, key))}`));
      await userEvent.hover(strip);
      const tip = await within(strip).findByRole("tooltip");
      for (const key of KEYS) {
        const diff = group.pick(tool(current, key)) - group.pick(tool(prev, key));
        expect(tip).toHaveTextContent(`${NAME[key]} ${deltaText(diff, group.unit)}`);
      }
      await userEvent.unhover(strip);
    }
    for (const key of KEYS) {
      const t = tool(current, key);
      expect(screen.getByRole("img", { name: `${NAME[key]} 사용률 ${halfUp(t.used * 100, t.accounts)}%` })).toBeInTheDocument();
    }
  });
});

describe("integrity I21 two-by-two cells against the people page", () => {
  const cross = crossByHand(current.persons);
  const cells = [
    { label: "둘 다 사용", count: cross.both, search: "?f=used" },
    { label: "Jira만", count: cross.jira, search: "?f=used&tool=j" },
    { label: "Smartsheet만", count: cross.smartsheet, search: "?f=used&tool=s" },
    { label: "둘 다 미사용", count: cross.none, search: "?f=idle" },
  ];

  it("I21 four cells add up to the people count and each cell shows the hand count", async () => {
    serveFixture();
    renderApp(`/?${PERIOD}`);
    const card = await region("두 도구 교차");
    expect(card).toHaveTextContent(`사람 ${num(current.persons.length)}명`);
    expect(cross.both + cross.jira + cross.smartsheet + cross.none).toBe(current.persons.length);
    const buttons = within(card).getAllByRole("button");
    for (const cell of cells) {
      const button = buttons.find((item) => (item.textContent ?? "").includes(cell.label));
      expect(button, cell.label).toBeDefined();
      expect(button).toHaveTextContent(new RegExp(`^${num(cell.count)}${cell.label}`));
    }
  });

  it.each(cells)(
    "I21 cell $label opens $search and the people rows are counted by the f5 #9 filter, not by the cell [e4 question]",
    async (cell) => {
      serveFixture();
      const router = renderApp(`/?${PERIOD}`);
      const card = await region("두 도구 교차");
      const button = within(card)
        .getAllByRole("button")
        .find((item) => (item.textContent ?? "").includes(cell.label));
      if (button === undefined) throw new Error(`cell ${cell.label} is missing`);
      await userEvent.click(button);
      await waitFor(() => expect(router.state.location.pathname).toBe("/people"));
      const params = new URLSearchParams(router.state.location.search);
      const expected = new URLSearchParams(cell.search);
      expect(params.get("f")).toBe(expected.get("f"));
      expect(params.get("tool")).toBe(expected.get("tool"));
      const rows = await bodyRowCount();
      const persons = current.persons;
      const byFilter =
        cell.search === "?f=idle"
          ? persons.filter((p) => [p.j, p.s].some((t) => t !== null && !t.used)).length
          : cell.search === "?f=used"
            ? persons.filter((p) => usedIn(p, "j") || usedIn(p, "s")).length
            : persons.filter((p) => usedIn(p, cell.search.endsWith("j") ? "j" : "s")).length;
      expect(rows).toBe(byFilter);
      expect(rows).not.toBe(cell.count);
    },
  );
});

describe("integrity I22 spread cards on the big synthetic set", () => {
  it("I22 reclaim card shows target to unused per tool and the totals match reclaim_total", async () => {
    serveFixture();
    renderApp(`/?${PERIOD}`);
    const card = await region("계정 회수");
    const total = current.reclaim_total;
    const unused = sum(current, (t) => t.unused);
    expect(sum(current, (t) => t.reclaim.target ?? 0)).toBe(total.target);
    expect(total.remaining).toBe(unused);
    expect(card).toHaveTextContent(`회수 대상${num(total.target ?? 0)}`);
    expect(card).toHaveTextContent(`남은 대상${num(unused)}`);
    for (const key of KEYS) {
      const t = tool(current, key);
      expect(card).toHaveTextContent(`${NAME[key]}${num(t.reclaim.target ?? 0)} → ${num(t.unused)}`);
    }
  });

  it("I22 idle span bars add up to the idle people and each bar is the hand count", async () => {
    serveFixture();
    renderApp(`/?${PERIOD}`);
    const card = await region("미사용 기간 분포");
    const starts = KEYS.map((key) => tool(current, key).history_from).filter((day): day is string => day !== null);
    const start = starts.sort()[0] ?? null;
    const idle = current.persons.filter((p) => !usedIn(p, "j") && !usedIn(p, "s"));
    const bins = [0, 0, 0, 0, 0];
    idle.forEach((p) => {
      const lasts = [p.j?.last, p.s?.last].filter((day): day is string => typeof day === "string").sort();
      const last = lasts[lasts.length - 1] ?? null;
      if (last === null || (start !== null && last < start)) {
        bins[4] += 1;
        return;
      }
      const days = dayNumber(current.today) - dayNumber(last);
      bins[days <= 30 ? 0 : days <= 60 ? 1 : days <= 90 ? 2 : 3] += 1;
    });
    const labels = ["1~30일", "31~60", "61~90", "90일+", "기록 전"];
    const shown = labels.map((label) => {
      const bar = within(card).getByRole("button", { name: new RegExp(`^${label.replace("+", "\\+")} \\d+명$`) });
      return Number((bar.getAttribute("aria-label") ?? "").match(/(\d+)명$/)?.[1]);
    });
    expect(shown).toEqual(bins);
    expect(shown.reduce((a, b) => a + b, 0)).toBe(crossByHand(current.persons).none);
    expect(card).toHaveTextContent(`미사용 ${num(idle.length)}명`);
  });

  it("I22 weekday bars add up to the daily sums and each weekday is the hand sum", async () => {
    serveFixture();
    renderApp(`/?${PERIOD}`);
    const card = await region("요일 리듬");
    const labels = ["월", "화", "수", "목", "금", "토", "일"];
    const hand = (key: Key) => {
      const sums = [0, 0, 0, 0, 0, 0, 0];
      tool(current, key).daily.forEach((item) => {
        sums[(new Date(`${item.day}T12:00:00Z`).getUTCDay() + 6) % 7] += item.value;
      });
      return sums;
    };
    const jira = hand("jira");
    const smartsheet = hand("smartsheet");
    labels.forEach((label, index) => {
      expect(within(card).getByRole("img", { name: `${label} Jira ${jira[index]} · Smartsheet ${smartsheet[index]}` })).toBeInTheDocument();
    });
    for (const key of KEYS) {
      const daily = tool(current, key).daily.reduce((total, item) => total + item.value, 0);
      expect((key === "jira" ? jira : smartsheet).reduce((a, b) => a + b, 0)).toBe(daily);
    }
  });

  it("I22 concentration top n is the hand-counted 80 percent point", async () => {
    serveFixture();
    renderApp(`/?${PERIOD}`);
    const card = await region("활동 집중도");
    const values = current.persons
      .map((p) => (p.j?.count ?? 0) + (p.s?.count ?? 0))
      .filter((value) => value > 0)
      .sort((a, b) => b - a);
    const total = values.reduce((a, b) => a + b, 0);
    let running = 0;
    let n = 0;
    while (running * 5 < total * 4) running += values[n++];
    expect(within(card).getByRole("img", { name: `상위 ${n}명이 활동의 80%` })).toBeInTheDocument();
    expect(card).toHaveTextContent(`사용 ${num(values.length)}명`);
  });

  it.each(KEYS)("I22 %s project bars are the first five of top in order with state slices adding up", async (key) => {
    serveFixture();
    renderApp(`/?${PERIOD}`);
    const card = await region(key === "jira" ? "Jira 프로젝트" : "Smartsheet 시트");
    const rows = within(card).getAllByRole("row").slice(1);
    const top = tool(current, key).top.slice(0, 5);
    expect(rows).toHaveLength(top.length);
    rows.forEach((row, index) => {
      const cells = within(row).getAllByRole("cell");
      expect(cells[0]).toHaveTextContent(top[index].name);
      expect(cells[2]).toHaveTextContent(new RegExp(`^${num(top[index].value)}$`));
      const band = within(cells[1]).getByRole("img");
      const parts = [...(band.getAttribute("aria-label") ?? "").matchAll(/ ([\d,]+)(?: · |$)/g)].map((m) =>
        Number(m[1].replace(/,/g, "")),
      );
      expect(parts.length).toBeGreaterThan(0);
      expect(parts.reduce((a, b) => a + b, 0)).toBe(top[index].value);
    });
  });
});

describe("integrity I23 people and projects pages on the big synthetic set", () => {
  it("I23 Jira idle rows equal jira.unused minus the merged Jira people", async () => {
    serveFixture();
    const jira = tool(current, "jira");
    renderApp(`/people?${PERIOD}&tool=j`);
    const people = await bodyRowCount();
    cleanup();
    serveFixture();
    renderApp(`/people?${PERIOD}&tool=j&f=idle`);
    const idle = await bodyRowCount();
    const merged = jira.accounts - people;
    expect(merged).toBe(MERGED_JIRA_PERSONS);
    expect(idle).toBe(current.persons.filter((p) => p.j !== null && !p.j.used).length);
    expect(jira.unused - idle).toBe(merged);
    expect(screen.getByRole("button", { name: `미사용 ${idle}` })).toHaveAttribute("aria-pressed", "true");
  });

  it("I23 Jira project rows equal the first tree level plus quiet", async () => {
    serveFixture();
    renderApp(`/projects?${PERIOD}`);
    const jira = tool(current, "jira");
    expect(await bodyRowCount("프로젝트 현황")).toBe(jira.tree.length + jira.quiet.length);
  });
});
