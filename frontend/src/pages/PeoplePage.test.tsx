import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import type { Person } from "../api/dashboard";
import { buildDashboard, serveDashboard } from "../test/fixtures/dashboard";
import { renderApp } from "../test/renderApp";

const PERIOD = "from=2026-12-01&to=2026-12-10";

const persons: Person[] = [
  {
    name: "다람",
    email: "daram@example.test",
    j: { used: true, last: "2026-12-10", count: 5, units: [["스페이스 가", 3], ["스페이스 나", 2]] },
    s: null,
  },
  {
    name: "가람",
    email: "garam@example.test",
    j: { used: false, last: null, count: 0, units: [] },
    s: { used: true, last: "2026-12-08", count: 9, units: [["시트 가", 9]] },
  },
  {
    name: "나람",
    email: "naram@example.test",
    j: null,
    s: { used: false, last: null, count: 0, units: [] },
  },
];

function open(search = "") {
  serveDashboard((period) => {
    const base = buildDashboard(period, { persons });
    const jira = base.tools.jira === null ? null : { ...base.tools.jira, accounts: 2, used: 1, unused: 1 };
    return { ...base, persons, tools: { ...base.tools, jira } };
  });
  return renderApp(`/people?${PERIOD}${search}`);
}

const bodyNames = () =>
  screen
    .getAllByRole("button", { expanded: false })
    .map((button) => button.textContent ?? "")
    .filter((text) => text.includes("람"))
    .map((text) => text.replace(/^▸/, "").slice(0, 2));

async function table() {
  return screen.findByRole("table");
}

describe("people filter and search", () => {
  it("shows the three filter buttons with overlapping counts", async () => {
    open();
    await table();
    expect(screen.getByRole("button", { name: "전체 3" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "미사용 2" })).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByRole("button", { name: "사용 2" })).toBeInTheDocument();
  });

  it("filters by the button and writes f to the URL, keeping the period", async () => {
    const router = open();
    await table();
    await userEvent.click(screen.getByRole("button", { name: "미사용 2" }));
    expect(bodyNames()).toEqual(["가람", "나람"]);
    expect(router.state.location.search).toContain("f=idle");
    expect(router.state.location.search).toContain(PERIOD);
    await userEvent.click(screen.getByRole("button", { name: "전체 3" }));
    expect(router.state.location.search).not.toContain("f=");
  });

  it("searches name and email and writes q", async () => {
    const router = open();
    await table();
    await userEvent.type(screen.getByRole("searchbox", { name: "이름 · 이메일 검색" }), "naram");
    expect(bodyNames()).toEqual(["나람"]);
    expect(router.state.location.search).toContain("q=naram");
  });

  it("shows 해당 인원 없음 for an empty result", async () => {
    open("&q=zzz");
    expect(await screen.findByText("해당 인원 없음")).toBeInTheDocument();
  });

  it("restores f, q and sort from the URL", async () => {
    open("&f=idle&q=람&sort=jl:asc");
    await table();
    expect(screen.getByRole("button", { name: "미사용 2" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("searchbox")).toHaveValue("람");
    expect(screen.getAllByRole("columnheader", { name: /최근 활동/ })[0]).toHaveAttribute("aria-sort", "ascending");
  });
});

describe("people table", () => {
  it("draws status, last activity and counts for each tool and 계정 없음 [A5-9 A2-14]", async () => {
    open();
    const rows = within(await table()).getAllByRole("row");
    const first = within(rows[2]).getAllByRole("cell").map((cell) => cell.textContent);
    expect(first[0]).toBe("● 사용");
    expect(first[1]).toBe("오늘");
    expect(first[2]).toBe("5");
    expect(first[4]).toBe("계정 없음");
    const second = within(rows[3]).getAllByRole("cell").map((cell) => cell.textContent);
    expect(second[0]).toBe("○ 미사용");
    expect(second[1]).toBe("활동 없음");
    expect(second[4]).toBe("● 사용");
    expect(second[5]).toBe("2일 전");
    expect(within(rows[2]).getByText("daram")).toBeInTheDocument();
    expect(screen.queryByRole("columnheader", { name: /맡은 프로젝트/ })).not.toBeInTheDocument();
  });

  it("cycles a column asc, desc, off with aria-sort and the sort param", async () => {
    const router = open();
    await table();
    const header = () => screen.getByRole("columnheader", { name: /활동 티켓/ });
    await userEvent.click(within(header()).getByRole("button"));
    expect(header()).toHaveAttribute("aria-sort", "ascending");
    expect(router.state.location.search).toContain("sort=jc%3Aasc");
    expect(bodyNames()).toEqual(["가람", "다람", "나람"]);
    await userEvent.click(within(header()).getByRole("button"));
    expect(header()).toHaveAttribute("aria-sort", "descending");
    expect(bodyNames()).toEqual(["다람", "가람", "나람"]);
    await userEvent.click(within(header()).getByRole("button"));
    expect(header()).toHaveAttribute("aria-sort", "none");
    expect(router.state.location.search).not.toContain("sort");
    expect(bodyNames()).toEqual(["다람", "가람", "나람"]);
  });
});

describe("people expand", () => {
  it("expands a row from the keyboard with units and counts [A5-10]", async () => {
    open();
    await table();
    const button = screen.getByRole("button", { name: /다람/ });
    button.focus();
    await userEvent.keyboard("{Enter}");
    expect(button).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("Jira 스페이스")).toBeInTheDocument();
    expect(screen.getByText("스페이스 가")).toBeInTheDocument();
    expect(screen.getByText("3건")).toBeInTheDocument();
    expect(screen.getByText("Smartsheet 시트")).toBeInTheDocument();
    expect(screen.getByText("계정 없음", { selector: "p" })).toBeInTheDocument();
    await userEvent.keyboard("{Enter}");
    expect(screen.queryByText("Jira 스페이스")).not.toBeInTheDocument();
  });

  it("shows 활동 없음 for an account without units", async () => {
    open();
    await table();
    await userEvent.click(screen.getByRole("button", { name: /가람/ }));
    expect(screen.getByText("활동 없음", { selector: "p" })).toBeInTheDocument();
    expect(screen.getByText("9건")).toBeInTheDocument();
  });

  it("expands and collapses every shown row", async () => {
    open("&f=idle");
    await table();
    await userEvent.click(screen.getByRole("button", { name: "모두 펼치기" }));
    await waitFor(() => expect(screen.getAllByRole("button", { expanded: true })).toHaveLength(2));
    await userEvent.click(screen.getByRole("button", { name: "모두 접기" }));
    expect(screen.queryAllByRole("button", { expanded: true })).toHaveLength(0);
  });
});

describe("people tool choice", () => {
  const tools = () => screen.getByRole("group", { name: "도구" });

  it("starts on 두 도구 next to the filters", async () => {
    open();
    await table();
    const group = tools();
    expect(within(group).getAllByRole("button").map((button) => button.textContent)).toEqual([
      "두 도구",
      "Jira",
      "Smartsheet",
    ]);
    expect(within(group).getByRole("button", { name: "두 도구" })).toHaveAttribute("aria-pressed", "true");
  });

  it("Jira: tool=j, no Smartsheet columns, no 계정 없음 rows, 미사용 = the Jira card [A4-9 A5-9]", async () => {
    const router = open();
    await table();
    await userEvent.click(within(tools()).getByRole("button", { name: "Jira" }));
    expect(router.state.location.search).toContain("tool=j");
    expect(screen.queryByRole("columnheader", { name: /활동 행/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("columnheader", { name: /Smartsheet/ })).not.toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: /활동 티켓/ })).toBeInTheDocument();
    expect(screen.queryByText("계정 없음")).not.toBeInTheDocument();
    expect(bodyNames()).toEqual(["다람", "가람"]);
    expect(screen.getByRole("button", { name: "전체 2" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "미사용 1" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "사용 1" })).toBeInTheDocument();
    await userEvent.click(within(tools()).getByRole("button", { name: "두 도구" }));
    expect(router.state.location.search).not.toContain("tool=");
  });

  it("keeps the choice when opened again and shows only that tool in the expanded row [A4-9]", async () => {
    open("&tool=s");
    await table();
    expect(within(tools()).getByRole("button", { name: "Smartsheet" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByRole("columnheader", { name: /활동 티켓/ })).not.toBeInTheDocument();
    expect(bodyNames()).toEqual(["가람", "나람"]);
    await userEvent.click(screen.getByRole("button", { name: /가람/ }));
    expect(screen.getByText("Smartsheet 시트")).toBeInTheDocument();
    expect(screen.queryByText("Jira 스페이스")).not.toBeInTheDocument();
  });

  it("keeps filter and search but drops a sort on the hidden tool", async () => {
    const router = open("&f=idle&q=람&sort=sc:asc");
    await table();
    await userEvent.click(within(tools()).getByRole("button", { name: "Jira" }));
    const search = router.state.location.search;
    expect(search).toContain("f=idle");
    expect(search).toContain("q=");
    expect(search).not.toContain("sort=");
    expect(bodyNames()).toEqual(["가람"]);
  });

  it("keeps a sort on a column that stays", async () => {
    const router = open("&sort=jc:desc");
    await table();
    await userEvent.click(within(tools()).getByRole("button", { name: "Jira" }));
    expect(router.state.location.search).toContain("sort=jc%3Adesc");
    expect(screen.getByRole("columnheader", { name: /활동 티켓/ })).toHaveAttribute("aria-sort", "descending");
  });
});

describe("people cell from the overview 2x2 [A5-24 I21]", () => {
  const tools = () => screen.getByRole("group", { name: "도구" });

  it("shows exactly the cell people with a chip in place of the filter, and the chip x drops cell", async () => {
    const router = open("&cell=jira-only&f=idle");
    await table();
    expect(bodyNames()).toEqual(["다람"]);
    const chip = screen.getByRole("group", { name: "개요 칸" });
    expect(chip).toHaveTextContent("개요 칸 · Jira만 · 1명");
    expect(screen.queryByRole("group", { name: "상태 필터" })).not.toBeInTheDocument();
    await userEvent.click(within(chip).getByRole("button", { name: "개요 칸 해제" }));
    expect(router.state.location.search).not.toContain("cell=");
    expect(screen.getByRole("group", { name: "상태 필터" })).toBeInTheDocument();
  });

  it("keeps tool and search working inside a cell", async () => {
    open("&cell=both-idle");
    await table();
    expect(bodyNames()).toEqual(["나람"]);
    await userEvent.click(within(tools()).getByRole("button", { name: "Jira" }));
    expect(screen.getByText("해당 인원 없음")).toBeInTheDocument();
    await userEvent.click(within(tools()).getByRole("button", { name: "Smartsheet" }));
    expect(bodyNames()).toEqual(["나람"]);
    await userEvent.type(screen.getByRole("searchbox"), "zz");
    expect(screen.getByText("해당 인원 없음")).toBeInTheDocument();
  });

  it("ignores an unknown cell value", async () => {
    open("&cell=nope");
    await table();
    expect(screen.queryByRole("group", { name: "개요 칸" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "전체 3" })).toBeInTheDocument();
  });
});

describe("people tool idle head when merged accounts differ [A4-9 I23]", () => {
  function openWithUnused(unused: number, search: string) {
    serveDashboard((period) => {
      const base = buildDashboard(period, { persons });
      const jira = base.tools.jira === null ? null : { ...base.tools.jira, accounts: 1 + unused, used: 1, unused };
      return { ...base, persons, tools: { ...base.tools, jira } };
    });
    return renderApp(`/people?${PERIOD}${search}`);
  }

  it("shows 미사용 n명 · 계정 k when the Jira idle people differ from the Jira card idle accounts", async () => {
    openWithUnused(3, "&tool=j");
    await table();
    expect(screen.getByRole("button", { name: "미사용 1명 · 계정 3" })).toBeInTheDocument();
  });

  it("keeps the plain idle count when they are the same", async () => {
    openWithUnused(1, "&tool=j");
    await table();
    expect(screen.getByRole("button", { name: "미사용 1" })).toBeInTheDocument();
  });

  it("does not compare in the both-tools view", async () => {
    openWithUnused(3, "");
    await table();
    expect(screen.getByRole("button", { name: "미사용 2" })).toBeInTheDocument();
  });
});
