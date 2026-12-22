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

function open(search = "", width = 1440) {
  serveDashboard((period) => {
    const base = buildDashboard(period, { persons });
    const jira = base.tools.jira === null ? null : { ...base.tools.jira, accounts: 2, used: 1, unused: 1 };
    return { ...base, persons, tools: { ...base.tools, jira } };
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
    expect(first[2]).toBe("● 사용");
    expect(first[1]).toBe("오늘");
    expect(first[0]).toBe("5");
    expect(first[4]).toBe("계정 없음");
    const second = within(rows[3]).getAllByRole("cell").map((cell) => cell.textContent);
    expect(second[2]).toBe("○ 미사용");
    expect(second[1]).toBe("활동 없음");
    expect(second[4]).toBe("● 사용");
    expect(second[5]).toBe("2일 전");
    expect(within(rows[2]).getByRole("button", { name: /다람/ })).toHaveAttribute("title", "다람 (daram)");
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

describe("people mirror layout [f5 v0.0.5-1차-4]", () => {
  it("mirrors both tools around the name with the group heads and the name column styled", async () => {
    open();
    const grid = await table();
    const [groups, heads] = within(grid).getAllByRole("row");
    const groupCells = within(groups).getAllByRole("columnheader");
    expect(groupCells.map((cell) => cell.textContent)).toEqual(["◀ Jira", "", "Smartsheet ▶"]);
    expect(groupCells[0]).toHaveClass("text-right", "text-jira-3");
    expect(groupCells[2]).toHaveClass("text-left", "text-ss-3");
    expect(within(heads).getAllByRole("columnheader").map((cell) => cell.textContent)).toEqual([
      "활동 티켓",
      "최근 활동",
      "상태",
      "이름",
      "상태",
      "최근 활동",
      "활동 행",
    ]);
    const nameHead = within(heads).getAllByRole("columnheader")[3];
    expect(nameHead).toHaveClass("bg-surface-2", "border-x-2", "text-center");
    const cells = within(within(grid).getAllByRole("row")[2]).getAllByRole("cell");
    expect(cells[3]).toHaveClass("border-x-2", "text-center");
    expect(cells[3]).not.toHaveClass("bg-surface-2");
    cells.slice(0, 3).forEach((cell) => expect(cell).toHaveClass("text-right"));
    cells.slice(4, 6).forEach((cell) => expect(cell).toHaveClass("text-left"));
    expect(cells[6]).toHaveClass("num", "text-right");
  });

  it("puts the name first with only that tool and no group heads when one tool is chosen", async () => {
    open("&tool=j");
    await table();
    expect(screen.queryByText("◀ Jira")).not.toBeInTheDocument();
    expect(headTexts()).toEqual(["이름", "상태", "최근 활동", "활동 티켓"]);
    const first = within(screen.getAllByRole("row")[1]).getAllByRole("cell");
    expect(first[0]).toHaveTextContent("다람");
    expect(first[0]).not.toHaveClass("bg-surface-2");
  });

  it("drops the mirror below 1024px and keeps the name first", async () => {
    open("", 1000);
    await table();
    expect(screen.queryByText("◀ Jira")).not.toBeInTheDocument();
    expect(screen.queryByText("Smartsheet ▶")).not.toBeInTheDocument();
    expect(headTexts()).toEqual(["이름", "상태", "최근 활동", "활동 티켓", "상태", "최근 활동", "활동 행"]);
  });

  it("keeps sorting from a mirrored header", async () => {
    const router = open();
    await table();
    const header = screen.getAllByRole("columnheader", { name: /활동 행/ })[0];
    await userEvent.click(within(header).getByRole("button"));
    expect(router.state.location.search).toContain("sort=sc%3Aasc");
    expect(header).toHaveAttribute("aria-sort", "ascending");
  });

  it("fixes the column widths with the name column at 180px and shades only the name head [f5-2차-11]", async () => {
    open();
    const grid = await table();
    expect(grid).toHaveClass("table-fixed");
    const cols = grid.querySelectorAll("col");
    expect(cols).toHaveLength(7);
    expect(cols[3]).toHaveClass("w-[180px]");
    expect([...cols].map((col) => col.className)).toEqual([
      "w-[12.3%]", "w-[14.76%]", "w-[14.76%]", "w-[180px]", "w-[14.76%]", "w-[14.76%]", "w-[12.3%]",
    ]);
    expect(grid.closest(".mx-auto")).toHaveClass("max-w-[1100px]");
    const nameHead = screen.getByRole("columnheader", { name: /^이름/ });
    expect(nameHead).toHaveClass("bg-surface-2");
    const groupMiddle = within(within(grid).getAllByRole("row")[0]).getAllByRole("columnheader")[1];
    expect(groupMiddle).not.toHaveClass("bg-surface-2");
    const name = screen.getByRole("button", { name: /다람/ });
    expect(name.querySelector(".truncate")).toHaveTextContent("다람");
    expect(name).toHaveAttribute("title", "다람 (daram)");
  });

  it("puts the name first in the fixed grid with one tool and keeps counts right aligned [f5-2차-11]", async () => {
    open("&tool=s");
    const grid = await table();
    const cols = grid.querySelectorAll("col");
    expect(cols).toHaveLength(4);
    expect(cols[0]).toHaveClass("w-[180px]");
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
    expect(cells.map((cell) => cell.getAttribute("colspan"))).toEqual(["3", null, "3"]);
    expect(cells[1]).toHaveTextContent("daram");
    expect(cells[1]).toHaveClass("border-x-2");
    expect(within(cells[0]).getByRole("heading", { name: "Jira 스페이스" })).toBeInTheDocument();
    const units = within(cells[0]).getByRole("list", { name: "Jira 단위별 건수" });
    expect(within(units).getAllByRole("listitem").map((item) => item.textContent)).toEqual(["스페이스 가 3건", "스페이스 나 2건"]);
    expect(within(cells[2]).getByRole("heading", { name: "Smartsheet 시트" })).toBeInTheDocument();
    expect(cells[2]).toHaveTextContent("계정 없음");
    expect(detail.querySelector(".truncate")).toBeNull();
    expect(detail.textContent).not.toContain(",");
    await userEvent.keyboard("{Enter}");
    expect(detailOf("다람")).toBeNull();
  });

  it("shows 활동 없음 for an account without units", async () => {
    open();
    await table();
    await userEvent.click(screen.getByRole("button", { name: /가람/ }));
    const cells = within(detailOf("가람") as HTMLElement).getAllByRole("cell");
    expect(cells[0]).toHaveTextContent("Jira 스페이스활동 없음");
    expect(within(cells[2]).getByRole("list", { name: "Smartsheet 단위별 건수" })).toHaveTextContent("시트 가 9건");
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
    expect(cells.map((cell) => cell.getAttribute("colspan"))).toEqual([null, "3"]);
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
    expect(screen.getByRole("columnheader", { name: /활동 티켓/ })).toHaveAttribute("aria-sort", "descending");
  });
});
