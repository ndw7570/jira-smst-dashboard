import { cleanup, screen, waitFor, within } from "@testing-library/react";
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

function open(search = "", width = 1440, list: Person[] = persons) {
  serveDashboard((period) => {
    const base = buildDashboard(period, { persons: list });
    const jira = base.tools.jira === null ? null : { ...base.tools.jira, accounts: 2, used: 1, unused: 1 };
    return { ...base, persons: list, tools: { ...base.tools, jira } };
  });
  return renderApp(`/people?${PERIOD}${search}`, width);
}

const headTexts = () => {
  const heads = screen.getAllByRole("row").find((row) => within(row).queryByRole("columnheader", { name: /이름/ }));
  return within(heads as HTMLElement).getAllByRole("columnheader").map((cell) => cell.textContent);
};

const bodyNames = () =>
  screen
    .getAllByRole("button", { expanded: false })
    .map((button) => button.textContent ?? "")
    .filter((text) => text.includes("람"))
    .map((text) => text.replace(/^▸/, "").slice(0, 2));

const countHead = (tool: string) =>
  screen.getByRole("button", { name: `${tool} 건수` }).closest("th") as HTMLElement;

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
    await userEvent.type(screen.getByRole("searchbox", { name: "이름, 이메일 검색" }), "naram");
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
    expect(first[8]).toBe("계정 없음");
    const second = within(rows[3]).getAllByRole("cell").map((cell) => cell.textContent);
    expect(second[0]).toBe("○ 미사용");
    expect(second[1]).toBe("활동 없음");
    expect(second[8]).toBe("● 사용");
    expect(second[7]).toBe("2일 전");
    expect(within(rows[2]).getByRole("button", { name: /다람/ })).toHaveAttribute("title", "다람 (daram)");
    expect(screen.queryByRole("columnheader", { name: /맡은 프로젝트/ })).not.toBeInTheDocument();
  });

  it("cycles a column asc, desc, off with aria-sort and the sort param", async () => {
    const router = open();
    await table();
    const header = () => countHead("Jira");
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

describe("people butterfly layout [f5 v0.0.5-1차-4 f5-2차-12]", () => {
  it("puts Jira status, last, count and bar left of the name and the Smartsheet mirror right of it, with the arrow and name pinned left in the name cell", async () => {
    open();
    const grid = await table();
    const [groups, heads] = within(grid).getAllByRole("row");
    const groupCells = within(groups).getAllByRole("columnheader");
    expect(groupCells.map((cell) => cell.textContent)).toEqual(["◀ Jira", "", "Smartsheet ▶"]);
    expect(groupCells.map((cell) => cell.getAttribute("colspan"))).toEqual(["4", null, "4"]);
    expect(groupCells[0]).toHaveClass("text-right", "text-jira-3");
    expect(groupCells[2]).toHaveClass("text-left", "text-ss-3");
    const headCells = within(heads).getAllByRole("columnheader");
    expect(headCells.map((cell) => cell.textContent)).toEqual([
      "상태",
      "최근 활동",
      "건수",
      "활동 (티켓)",
      "이름",
      "활동 (행)",
      "건수",
      "최근 활동",
      "상태",
    ]);
    expect(within(headCells[2]).getByRole("button", { name: "Jira 건수" })).toBeInTheDocument();
    expect(within(headCells[6]).getByRole("button", { name: "Smartsheet 건수" })).toBeInTheDocument();
    expect(within(headCells[3]).queryByRole("button")).toBeNull();
    expect(headCells[3]).not.toHaveAttribute("aria-sort");
    expect(headCells[4]).toHaveClass("bg-surface-2", "border-x-2", "text-center");
    const cells = within(within(grid).getAllByRole("row")[2]).getAllByRole("cell");
    expect(cells[4]).toHaveClass("border-x-2", "text-center");
    expect(cells[4]).not.toHaveClass("bg-surface-2");
    const nameButton = within(cells[4]).getByRole("button");
    expect(nameButton).toHaveClass("w-full", "justify-start", "text-left");
    expect(nameButton).not.toHaveClass("justify-center");
    expect(nameButton.firstElementChild).toHaveTextContent("▸");
    expect(cells[0]).toHaveClass("text-left");
    expect(cells[1]).toHaveClass("text-right");
    expect(cells[2]).toHaveClass("num", "text-right");
    expect(cells[6]).toHaveClass("num", "text-left");
    expect(cells[7]).toHaveClass("text-left");
    expect(cells[8]).toHaveClass("text-right");
  });

  it("fixes the text columns in px, leaves the two bar columns to share the rest and drops the 1,100px cap", async () => {
    open();
    const grid = await table();
    expect(grid).toHaveClass("table-fixed");
    expect([...grid.querySelectorAll("col")].map((col) => col.className)).toEqual([
      "w-[92px]", "w-[96px]", "w-[72px]", "", "w-[170px]", "", "w-[72px]", "w-[96px]", "w-[92px]",
    ]);
    expect(document.querySelector(".max-w-\\[1100px\\]")).toBeNull();
    const name = screen.getByRole("button", { name: /다람/ });
    expect(name.querySelector(".truncate")).toHaveTextContent("다람");
    expect(name).toHaveAttribute("title", "다람 (daram)");
  });

  it("draws bars from the name outward, scaled by the whole period reference (here the 95th percentile equals the busiest)", async () => {
    const raram: Person = {
      name: "라람",
      email: "raram@example.test",
      j: { used: true, last: "2026-12-09", count: 2, units: [] },
      s: { used: true, last: "2026-12-09", count: 3, units: [] },
    };
    open("", 1440, [...persons, raram]);
    await table();
    const rowOf = (name: string) => screen.getByRole("button", { name: new RegExp(name) }).closest("tr") as HTMLElement;
    const bars = (name: string) => within(rowOf(name)).getAllByRole("cell").filter((_, index) => index === 3 || index === 5);
    const fill = (cell: HTMLElement) => cell.querySelector<HTMLElement>("[data-bar]");
    const [darJ, darS] = bars("다람");
    expect(fill(darJ)?.style.width).toBe("100%");
    expect(fill(darJ)).toHaveClass("right-0", "bg-jira");
    expect(fill(darS)).toBeNull();
    expect(darS.textContent).toBe("");
    const [garJ, garS] = bars("가람");
    expect(fill(garJ)?.style.width).toBe("2%");
    expect(fill(garJ)).toHaveClass("bg-jira-soft");
    expect(fill(garS)?.style.width).toBe("100%");
    expect(fill(garS)).toHaveClass("left-0", "bg-ss");
    for (const cell of [darJ, garJ, garS]) {
      expect(cell.textContent).toBe("");
      expect(cell.firstElementChild).toHaveAttribute("aria-hidden", "true");
    }
    cleanup();
    open("&q=raram", 1440, [...persons, raram]);
    await table();
    const [rarJ, rarS] = bars("라람");
    expect(parseFloat(fill(rarJ)?.style.width ?? "")).toBeCloseTo(40);
    expect(parseFloat(fill(rarS)?.style.width ?? "")).toBeCloseTo(33.333, 2);
  });

  it("colours a last activity older than 120 days with the warning ink", async () => {
    const old: Person[] = [
      { name: "오래", email: "old@example.test", j: { used: false, last: "2026-08-01", count: 0, units: [] }, s: null },
      { name: "경계", email: "edge@example.test", j: { used: false, last: "2026-08-12", count: 0, units: [] }, s: null },
    ];
    open("", 1440, old);
    await table();
    const lastOf = (name: string) =>
      within(screen.getByRole("button", { name: new RegExp(name) }).closest("tr") as HTMLElement).getAllByRole("cell")[1];
    expect(lastOf("오래")).toHaveTextContent("131일 전");
    expect(lastOf("오래")).toHaveClass("text-warn-ink");
    expect(lastOf("경계")).toHaveTextContent("120일 전");
    expect(lastOf("경계")).not.toHaveClass("text-warn-ink");
  });

  it("explains the bars in one legend line on a wide screen", async () => {
    open();
    await table();
    const legend = screen.getByTestId("bar-legend");
    expect(legend).toHaveTextContent("Jira 활동 티켓, 이름에서 왼쪽으로 자람");
    expect(legend).toHaveTextContent("Smartsheet 활동 행, 이름에서 오른쪽으로 자람");
    expect(legend).toHaveTextContent("Jira 막대 100 = 상위 5% 지점 5건");
    expect(legend).toHaveTextContent("Smartsheet 막대 100 = 상위 5% 지점 9건");
    expect(legend.textContent).not.toContain("·");
  });

  const jiraPerson = (index: number, count: number | null): Person => ({
    name: `합성${String(index).padStart(2, "0")}`,
    email: `p95-${index}@example.test`,
    j: count === null ? null : { used: count > 0, last: count > 0 ? "2026-12-09" : null, count, units: [] },
    s: count === null ? { used: true, last: "2026-12-09", count: 1, units: [] } : null,
  });
  const rowOfName = (name: string) => screen.getByRole("button", { name: new RegExp(name) }).closest("tr") as HTMLElement;
  const jiraBarCell = (name: string) => within(rowOfName(name)).getAllByRole("cell")[3];

  it("scales bars by the nearest-rank 95th percentile, ceil(0.95 x n)-th ascending count among people with an account of that tool (0 kept, 계정 없음 left out), whatever the filter or search", async () => {
    const list = [
      ...Array.from({ length: 20 }, (_, index) => jiraPerson(index, index * 10)),
      ...Array.from({ length: 21 }, (_, index) => jiraPerson(20 + index, null)),
    ];
    open("", 1440, list);
    await table();
    expect(screen.getByTestId("bar-legend")).toHaveTextContent("Jira 막대 100 = 상위 5% 지점 180건");
    const half = jiraBarCell("합성09").querySelector<HTMLElement>("[data-bar]");
    expect(parseFloat(half?.style.width ?? "")).toBeCloseTo(50);
    expect(jiraBarCell("합성18").querySelector<HTMLElement>("[data-bar]")?.style.width).toBe("100%");
    expect(jiraBarCell("합성18").querySelector("[data-over]")).toBeNull();
    expect(jiraBarCell("합성18")).not.toHaveAttribute("title");
    expect(jiraBarCell("합성00").querySelector<HTMLElement>("[data-bar]")?.style.width).toBe("2%");
    cleanup();
    open("&q=p95-9@", 1440, list);
    await table();
    expect(parseFloat(jiraBarCell("합성09").querySelector<HTMLElement>("[data-bar]")?.style.width ?? "")).toBeCloseTo(50);
    expect(screen.getByTestId("bar-legend")).toHaveTextContent("Jira 막대 100 = 상위 5% 지점 180건");
  });

  it("fills the bar of a person over the reference, marks its outer end and says 기준 넘음 to the eye and the screen reader", async () => {
    const list = [
      ...Array.from({ length: 20 }, (_, index) => jiraPerson(index, index * 10)),
      { name: "넘음", email: "over@example.test", j: null, s: { used: true, last: "2026-12-09", count: 500, units: [] } },
      ...Array.from({ length: 19 }, (_, index) => ({
        name: `시트${String(index).padStart(2, "0")}`,
        email: `s-${index}@example.test`,
        j: null,
        s: { used: true, last: "2026-12-09", count: index + 1, units: [] },
      })),
    ];
    open("", 1440, list);
    await table();
    const jira = jiraBarCell("합성19");
    expect(jira.querySelector<HTMLElement>("[data-bar]")?.style.width).toBe("100%");
    expect(jira.querySelector("[data-over]")).toHaveClass("left-0", "bg-jira-3", "w-[2px]");
    expect(jira).toHaveAttribute("title", "기준 넘음");
    expect(jira).toHaveTextContent("기준 넘음");
    expect(jira.querySelector(".sr-only")).toHaveTextContent("기준 넘음");
    const ss = within(rowOfName("넘음")).getAllByRole("cell")[5];
    expect(ss.querySelector<HTMLElement>("[data-bar]")?.style.width).toBe("100%");
    expect(ss.querySelector("[data-over]")).toHaveClass("right-0", "bg-ss-3", "w-[2px]");
    expect(ss).toHaveAttribute("title", "기준 넘음");
    expect(screen.getByTestId("bar-legend")).toHaveTextContent("Smartsheet 막대 100 = 상위 5% 지점 19건");
  });

  it("falls back to the busiest count when the 95th percentile is 0 and draws no bars when that is 0 too", async () => {
    const list: Person[] = Array.from({ length: 20 }, (_, index) => ({
      name: `영${String(index).padStart(2, "0")}`,
      email: `zero-${index}@example.test`,
      j: { used: index === 19, last: index === 19 ? "2026-12-09" : null, count: index === 19 ? 7 : 0, units: [] },
      s: { used: false, last: null, count: 0, units: [] },
    }));
    open("", 1440, list);
    await table();
    const legend = screen.getByTestId("bar-legend");
    expect(legend).toHaveTextContent("Jira 막대 100 = 최대 7건");
    expect(legend).toHaveTextContent("Smartsheet 막대 없음, 모두 0건");
    const cells = within(rowOfName("영19")).getAllByRole("cell");
    expect(cells[3].querySelector<HTMLElement>("[data-bar]")?.style.width).toBe("100%");
    expect(cells[3].querySelector("[data-over]")).toBeNull();
    expect(cells[5].querySelector("[data-bar]")).toBeNull();
    expect(document.querySelector("tbody td:nth-child(6) [data-bar]")).toBeNull();
  });

  it("puts the name first with that tool's bar growing right when one tool is chosen", async () => {
    open("&tool=j");
    const grid = await table();
    expect(screen.queryByText("◀ Jira")).not.toBeInTheDocument();
    expect(headTexts()).toEqual(["이름", "상태", "최근 활동", "건수", "활동 (티켓)"]);
    expect([...grid.querySelectorAll("col")].map((col) => col.className)).toEqual([
      "w-[170px]", "w-[92px]", "w-[96px]", "w-[72px]", "",
    ]);
    const first = within(screen.getAllByRole("row")[1]).getAllByRole("cell");
    expect(first[0]).toHaveTextContent("다람");
    expect(first[0]).not.toHaveClass("bg-surface-2");
    expect(first[4].querySelector("[data-bar]")).toHaveClass("left-0", "bg-jira");
    expect(screen.getByTestId("bar-legend")).toHaveTextContent("Jira 활동 티켓, 이름에서 오른쪽으로 자람");
    expect(screen.getByTestId("bar-legend")).not.toHaveTextContent("Smartsheet");
  });

  it("drops the bars and the mirror below 1024px and keeps the name first", async () => {
    open("", 1000);
    const grid = await table();
    expect(screen.queryByText("◀ Jira")).not.toBeInTheDocument();
    expect(screen.queryByText("Smartsheet ▶")).not.toBeInTheDocument();
    expect(headTexts()).toEqual(["이름", "상태", "최근 활동", "활동 티켓", "상태", "최근 활동", "활동 행"]);
    expect(grid.querySelector("[data-bar]")).toBeNull();
    expect(screen.queryByTestId("bar-legend")).toBeNull();
    cleanup();
    open("&tool=s", 1000);
    await table();
    expect(headTexts()).toEqual(["이름", "상태", "최근 활동", "활동 행"]);
    expect(document.querySelector("[data-bar]")).toBeNull();
  });

  it("keeps sorting from a mirrored header", async () => {
    const router = open();
    await table();
    const header = countHead("Smartsheet");
    await userEvent.click(within(header).getByRole("button"));
    expect(router.state.location.search).toContain("sort=sc%3Aasc");
    expect(header).toHaveAttribute("aria-sort", "ascending");
  });

  it("keeps counts right aligned with one tool [f5-2차-11]", async () => {
    open("&tool=s");
    const grid = await table();
    const cells = within(within(grid).getAllByRole("row")[1]).getAllByRole("cell");
    expect(cells[3]).toHaveClass("num", "text-right");
  });

  it("has no middle dot in the people screen text", async () => {
    open();
    await table();
    expect(screen.getByRole("main").textContent).not.toContain("·");
    expect(screen.getByRole("searchbox")).toHaveAttribute("placeholder", "이름, 이메일 검색");
  });
});

const detailOf = (name: string) => {
  const button = screen.getByRole("button", { name: new RegExp(name) });
  const id = button.getAttribute("aria-controls");
  return id === null ? null : document.getElementById(id);
};

describe("people expand", () => {
  it("opens a helper row under the person with the email id under the name and units under each tool [A5-10 f5-2차-11 가]", async () => {
    open();
    const grid = await table();
    const rowsBefore = within(grid).getAllByRole("row").length;
    const button = screen.getByRole("button", { name: "다람 (daram)" });
    expect(screen.queryByTestId("matched-email")).toBeNull();
    button.focus();
    await userEvent.keyboard("{Enter}");
    expect(button).toHaveAttribute("aria-expanded", "true");
    const detail = detailOf("다람") as HTMLElement;
    expect(detail.tagName).toBe("TR");
    expect(within(grid).getAllByRole("row")).toHaveLength(rowsBefore + 1);
    expect(detail.previousElementSibling).toBe(button.closest("tr"));
    const cells = within(detail).getAllByRole("cell");
    expect(cells.map((cell) => cell.getAttribute("colspan"))).toEqual(["4", null, "4"]);
    expect(cells[1]).toHaveTextContent("daram");
    expect(cells[1]).toHaveClass("border-x-2");
    expect(within(cells[0]).getByRole("heading", { name: "Jira 스페이스" })).toBeInTheDocument();
    const units = within(cells[0]).getByRole("list", { name: "Jira 단위별 건수" });
    expect(within(units).getAllByRole("listitem").map((item) => item.textContent)).toEqual(["스페이스 가 3건", "스페이스 나 2건"]);
    expect(units).toHaveClass("justify-end");
    expect(within(cells[2]).getByRole("heading", { name: "Smartsheet 시트" })).toBeInTheDocument();
    expect(cells[2]).toHaveTextContent("계정 없음");
    expect(detail.querySelector(".truncate")).toBeNull();
    expect(detail.textContent).not.toContain(",");
    await userEvent.keyboard("{Enter}");
    expect(detailOf("다람")).toBeNull();
  });

  it("shows 기간 안 활동 없음 for an account without units [f5-2차-12]", async () => {
    open();
    await table();
    await userEvent.click(screen.getByRole("button", { name: /가람/ }));
    const cells = within(detailOf("가람") as HTMLElement).getAllByRole("cell");
    expect(cells[0]).toHaveTextContent("Jira 스페이스기간 안 활동 없음");
    const units = within(cells[2]).getByRole("list", { name: "Smartsheet 단위별 건수" });
    expect(units).toHaveTextContent("시트 가 9건");
    expect(units).not.toHaveClass("justify-end");
  });

  it("keeps the column edges in the helper row below the mirror width and with one tool", async () => {
    open("", 800);
    await table();
    await userEvent.click(screen.getByRole("button", { name: /다람/ }));
    let cells = within(detailOf("다람") as HTMLElement).getAllByRole("cell");
    expect(cells.map((cell) => cell.getAttribute("colspan"))).toEqual([null, "3", "3"]);
    expect(cells[0]).toHaveTextContent("daram");
    cleanup();
    open("&tool=j");
    await table();
    await userEvent.click(screen.getByRole("button", { name: /다람/ }));
    cells = within(detailOf("다람") as HTMLElement).getAllByRole("cell");
    expect(cells.map((cell) => cell.getAttribute("colspan"))).toEqual([null, "4"]);
  });

  it("shows the email id on a closed row that the search found by email [review I1]", async () => {
    open("&q=daram");
    await table();
    expect(screen.getByTestId("matched-email")).toHaveTextContent("daram");
    cleanup();
    open("&q=다람");
    await table();
    expect(screen.queryByTestId("matched-email")).toBeNull();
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
    expect(countHead("Jira")).toBeInTheDocument();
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
    expect(detailOf("가람")).toHaveTextContent("Smartsheet 시트시트 가 9건");
    expect(detailOf("가람")).not.toHaveTextContent("Jira");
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
    expect(countHead("Jira")).toHaveAttribute("aria-sort", "descending");
  });
});
