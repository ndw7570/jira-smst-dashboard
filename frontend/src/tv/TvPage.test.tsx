import { readFileSync } from "node:fs";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { http } from "msw";
import { RouterProvider, createMemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { routes } from "../router";
import { buildTv, noReasons, serveTv, shortHistoryTv, syntheticMoney } from "../test/fixtures/tv";
import { fail, ok, server } from "../test/server";
import { setViewport } from "../test/viewport";
import { TV_REFRESH_MS, type TvPeopleWork, type TvPeopleWorkPerson, type TvPeopleWorkUnit } from "../api/tv";
import { tv as tokens } from "../styles/tokens";
import { parseTvParams } from "./params";
import { pieceFits } from "./charts";
import { C } from "./theme";

const CURRENCY = /\d\s*(원|만원)/;
const SINCE_WORDS = /부터 보입니다|기록 시작|직전 기록 없음|직전 비교 없음|부터/;

function monthBars(root: Element = document.body) {
  return Array.from(root.querySelectorAll("[data-bar]")) as HTMLElement[];
}

function openTv(path = "/tv", { reducedMotion = false, size = [1920, 1080] }: { reducedMotion?: boolean; size?: [number, number] } = {}) {
  setViewport(size[0], { reducedMotion });
  Object.defineProperty(window, "innerWidth", { configurable: true, value: size[0] });
  Object.defineProperty(window, "innerHeight", { configurable: true, value: size[1] });
  return mount(path);
}

function mount(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return router;
}

const stage = () => screen.getByTestId("tv-stage");
const boardNumber = () => screen.getByTestId("tv-board").getAttribute("data-board");
const stepShown = () => (screen.queryByTestId("tv-all") ? "전체" : boardNumber());

async function toBoardOne() {
  await screen.findByTestId("tv-all");
  press("ArrowRight");
  return screen.getByTestId("tv-board");
}

async function advance(ms: number) {
  await act(async () => {
    vi.advanceTimersByTime(ms);
  });
}

function press(key: string) {
  fireEvent.keyDown(window, { key });
}

function sizeOf(element: Element): number | null {
  const fromStyle = (element as HTMLElement).style?.fontSize;
  if (fromStyle) return Number.parseFloat(fromStyle);
  const fromAttr = element.getAttribute("font-size");
  return fromAttr === null ? null : Number.parseFloat(fromAttr);
}

function smallFonts(root: Element, min: number) {
  return Array.from(root.querySelectorAll("*"))
    .map((element) => ({ element, size: sizeOf(element) }))
    .filter(({ size }) => size !== null && size < min)
    .map(({ element, size }) => `${element.tagName}:${size}:${element.textContent?.slice(0, 20)}`);
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
  vi.setSystemTime(new Date("2026-12-17T10:00:00+09:00"));
});

afterEach(() => {
  vi.useRealTimers();
});

describe("tv access", () => {
  it("opens without a login session and sends no credentials", async () => {
    const requests = serveTv();
    const router = openTv();
    expect(await screen.findByTestId("tv-all")).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/tv");
    expect(requests[0].headers.get("Authorization")).toBeNull();
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
  });

  it("shows 찾을 수 없음 when the api answers 404 [A2-9]", async () => {
    server.use(http.get("*/api/usage/tv/", () => fail(404, "TV_DISABLED")));
    openTv();
    expect(await screen.findByRole("heading", { name: "찾을 수 없음" })).toBeInTheDocument();
    expect(screen.queryByTestId("tv-board")).not.toBeInTheDocument();
  });

  it.each([
    [404, "TV_DISABLED", "찾을 수 없음"],
    [403, "TV_FORBIDDEN", "TV 화면은 회사 네트워크에서만 열립니다"],
  ])("drops the shown data when a later refresh answers %i", async (status, code, title) => {
    serveTv();
    openTv("/tv?board=1");
    await screen.findByTestId("tv-board");
    server.use(http.get("*/api/usage/tv/", () => fail(status, code)));
    await advance(60_000);
    expect(await screen.findByRole("heading", { name: title })).toBeInTheDocument();
    expect(screen.queryByTestId("tv-board")).not.toBeInTheDocument();
    expect(screen.queryByText(/데이터 멈춤/)).not.toBeInTheDocument();
    expect(screen.queryByRole("contentinfo")).not.toBeInTheDocument();
  });

  it("shows only the company-network message on 403", async () => {
    server.use(http.get("*/api/usage/tv/", () => fail(403, "TV_FORBIDDEN")));
    openTv();
    expect(await screen.findByRole("heading", { name: "TV 화면은 회사 네트워크에서만 열립니다" })).toBeInTheDocument();
    expect(screen.queryByTestId("tv-board")).not.toBeInTheDocument();
    expect(screen.queryByText(/갱신/)).not.toBeInTheDocument();
  });
});

describe("rotation", () => {
  it("moves to the next board every 30 seconds and wraps 6 to 전체 [A2-3, f7-55]", async () => {
    serveTv();
    openTv();
    await toBoardOne();
    const seen = [stepShown()];
    for (let i = 0; i < 6; i += 1) {
      await advance(30_000);
      seen.push(stepShown());
    }
    expect(seen).toEqual(["1", "2", "3", "4", "5", "6", "전체"]);
  });

  it("does not move before 30 seconds", async () => {
    serveTv();
    openTv();
    await toBoardOne();
    await advance(29_000);
    expect(boardNumber()).toBe("1");
  });

  it("pauses and resumes with the space key [A2-3]", async () => {
    serveTv();
    openTv();
    await toBoardOne();
    press(" ");
    await advance(90_000);
    expect(boardNumber()).toBe("1");
    expect(screen.getByTestId("tv-paused")).toHaveTextContent("");
    expect(stage().querySelector("footer")).not.toHaveTextContent("멈춤");
    press(" ");
    await advance(30_000);
    expect(boardNumber()).toBe("2");
  });

  it("stays on board 3 with ?board=3 [A2-3]", async () => {
    serveTv();
    openTv("/tv?board=3");
    await screen.findByTestId("tv-board");
    expect(boardNumber()).toBe("3");
    await advance(120_000);
    expect(boardNumber()).toBe("3");
  });

  it("keeps the fixed board when the arrow keys are pressed", async () => {
    serveTv();
    openTv("/tv?board=3");
    await screen.findByTestId("tv-board");
    press("ArrowRight");
    expect(boardNumber()).toBe("3");
    press("ArrowLeft");
    press("ArrowLeft");
    expect(boardNumber()).toBe("3");
  });

  it("rotates only the listed boards and honours ?interval", async () => {
    serveTv();
    openTv("/tv?boards=2,3&interval=45");
    await screen.findByTestId("tv-all");
    await advance(67_500);
    expect(boardNumber()).toBe("2");
    expect(screen.getByTestId("tv-board-name")).toHaveTextContent(/^순환 2 \/ 6 사용량 현황$/);
    expect(screen.getByRole("contentinfo").querySelectorAll("i")).toHaveLength(2);
    await advance(30_000);
    expect(boardNumber()).toBe("2");
    await advance(15_000);
    expect(boardNumber()).toBe("3");
    await advance(45_000);
    expect(stepShown()).toBe("전체");
  });

  it("moves by hand with the arrow keys", async () => {
    serveTv();
    openTv();
    await toBoardOne();
    press("ArrowLeft");
    expect(stepShown()).toBe("전체");
    press("ArrowLeft");
    expect(boardNumber()).toBe("6");
    press("ArrowRight");
    press("ArrowRight");
    press("ArrowRight");
    expect(boardNumber()).toBe("2");
  });
});

describe("refresh and stale band", () => {
  it("refetches every 60 seconds and not before [f7-30]", async () => {
    const requests = serveTv();
    openTv();
    await toBoardOne();
    expect(requests).toHaveLength(1);
    await advance(59_000);
    expect(requests).toHaveLength(1);
    await advance(1_000);
    await waitFor(() => expect(requests).toHaveLength(2));
    await advance(60_000);
    await waitFor(() => expect(requests).toHaveLength(3));
  });

  it("shows 데이터 멈춤 after 180 seconds without success, keeps the data, and clears on success [A2-4, f7-30]", async () => {
    serveTv();
    openTv("/tv?board=1");
    await screen.findByTestId("tv-board");
    let calls = 0;
    server.use(
      http.get("*/api/usage/tv/", () => {
        calls += 1;
        return fail(500, "SERVER_ERROR");
      }),
    );
    await advance(60_000);
    await waitFor(() => expect(calls).toBe(1));
    await advance(60_000);
    await waitFor(() => expect(calls).toBe(2));
    await advance(59_000);
    expect(screen.queryByText(/데이터 멈춤/)).not.toBeInTheDocument();
    await advance(2_000);
    expect(await screen.findByText(/데이터 멈춤/)).toBeInTheDocument();
    expect(screen.getByText(/데이터 멈춤/)).toHaveTextContent("180초 넘게");
    expect(screen.getByTestId("tv-board")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "계정 현황" })).toBeInTheDocument();

    server.use(http.get("*/api/usage/tv/", () => ok(buildTv())));
    await advance(60_000);
    await waitFor(() => expect(screen.queryByText(/데이터 멈춤/)).not.toBeInTheDocument());
  });

  it("shows 갱신 n초 후 without the time, counting down every second and starting at 60 after the next answer [f8-15]", async () => {
    serveTv();
    openTv();
    await toBoardOne();
    const refresh = screen.getByTestId("tv-refresh");
    expect(refresh).toHaveTextContent(/^갱신 60초 후$/);
    expect(parseFloat(getComputedStyle(refresh).fontSize)).toBeGreaterThanOrEqual(28);
    await advance(1_000);
    expect(screen.getByTestId("tv-refresh")).toHaveTextContent(/^갱신 59초 후$/);
    await advance(9_000);
    expect(screen.getByTestId("tv-refresh")).toHaveTextContent(/^갱신 50초 후$/);
    await advance(50_000);
    await waitFor(() => expect(screen.getByTestId("tv-refresh")).toHaveTextContent(/^갱신 60초 후$/));
    await advance(1_000);
    expect(screen.getByTestId("tv-refresh")).toHaveTextContent(/^갱신 59초 후$/);
  });
});

describe("combined view", () => {
  it("stays combined after 30 seconds and A toggles to rotation and back [A2-8]", async () => {
    serveTv();
    openTv("/tv?view=all");
    expect(await screen.findByTestId("tv-all")).toBeInTheDocument();
    await advance(31_000);
    expect(screen.getByTestId("tv-all")).toBeInTheDocument();
    for (const title of ["계정 현황", "사용량 현황", "활동 상위 프로젝트", "계정 추이", "미사용자", "계정 변동"]) {
      expect(within(screen.getByTestId("tv-all")).getByRole("region", { name: title })).toBeInTheDocument();
    }
    press("a");
    expect(screen.getByRole("button", { name: "순환" })).toHaveAttribute("aria-pressed", "true");
    await advance(45_000);
    expect(boardNumber()).toBe("1");
    press("A");
    expect(screen.getByTestId("tv-all")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "전체" })).toHaveAttribute("aria-pressed", "true");
  });

  it("switches with the header buttons", async () => {
    serveTv();
    openTv();
    await toBoardOne();
    fireEvent.click(screen.getByRole("button", { name: "전체" }));
    expect(screen.getByTestId("tv-all")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "전체" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: "순환" }));
    expect(screen.getByTestId("tv-board")).toBeInTheDocument();
  });

  it("shows the same headline numbers as the boards [A2-8]", async () => {
    serveTv(() => buildTv({ money: syntheticMoney }));
    openTv("/tv?view=all");
    const all = await screen.findByTestId("tv-all");
    const accounts = within(all).getByRole("region", { name: "계정 현황" });
    expect(accounts).toHaveTextContent("64%");
    const usage = within(all).getByRole("region", { name: "사용량 현황" });
    expect(usage).toHaveTextContent("140");
    const changes = within(all).getByRole("region", { name: "계정 변동" });
    expect(changes).toHaveTextContent("생성1건");
    expect(changes).toHaveTextContent("회수4개");
  });
});

describe("boards", () => {
  it("board 6 shows 1 · 1 · 1 in the flow for added, changed and removed [A2-6]", async () => {
    serveTv();
    openTv("/tv?board=6");
    const flow = await screen.findByTestId("event-line");
    expect(within(flow).getByText("생성 1")).toBeInTheDocument();
    expect(within(flow).getByText("수정 1")).toBeInTheDocument();
    expect(within(flow).getByText("삭제 1")).toBeInTheDocument();
  });

  it.each(["/tv?view=all", "/tv?board=1", "/tv?board=4", "/tv?board=6"])("%s has no currency even when money is given [A2-7, f7-44]", async (path) => {
    serveTv(() => buildTv({ money: syntheticMoney }));
    openTv(path);
    await screen.findByTestId(path.includes("all") ? "tv-all" : "tv-board");
    expect(stage().textContent).not.toMatch(CURRENCY);
  });

  it("the combined view has no font under 22px", async () => {
    serveTv(() => buildTv({ money: syntheticMoney }));
    openTv("/tv?view=all");
    await screen.findByTestId("tv-all");
    expect(smallFonts(stage(), 22)).toEqual([]);
  });

  it("keeps text inside the 48px safe area [A2-5]", async () => {
    serveTv();
    openTv();
    await toBoardOne();
    expect(screen.getByTestId("tv-safe").style.inset).toBe("48px");
    const outside = Array.from(stage().children).filter((child) => child.getAttribute("data-testid") !== "tv-safe");
    expect(outside).toEqual([]);
  });

  it.each([1, 2, 3, 4, 5, 6])("board %i renders a calm placeholder when a tool is not collected yet", async (n) => {
    const base = buildTv();
    serveTv(() => ({
      ...base,
      tools: { jira: base.tools.jira, smartsheet: null },
      total: null,
      seats: { ...base.seats, smartsheet: null, total: null },
    }));
    openTv(`/tv?board=${n}`);
    await screen.findByTestId("tv-board");
    expect(screen.queryByText("데이터를 받지 못했습니다")).not.toBeInTheDocument();
  });

  it("renders every board and the combined view when both tools are not collected", async () => {
    const base = buildTv();
    const empty = {
      ...base,
      tools: { jira: null, smartsheet: null },
      total: null,
      seats: { jira: null, smartsheet: null, total: null },
    };
    serveTv(() => empty);
    openTv("/tv?board=1");
    expect(await screen.findAllByText(/수집 전/)).not.toHaveLength(0);
    for (let i = 0; i < 5; i += 1) press("ArrowRight");
    press("a");
    expect(screen.getByTestId("tv-all")).toBeInTheDocument();
  });
});

function bigSentences(root: Element) {
  return Array.from(root.querySelectorAll("*"))
    .filter((element) => (sizeOf(element) ?? 0) >= 48 && /부터|보입니다/.test(element.textContent ?? ""))
    .map((element) => `${element.tagName}:${sizeOf(element)}:${element.textContent?.slice(0, 20)}`);
}

describe("round 2", () => {
  it("has a 웹 화면 button next to the mode switch that goes to / [A2-14]", async () => {
    serveTv();
    const router = openTv();
    await toBoardOne();
    const web = screen.getByRole("button", { name: "웹 화면" });
    expect(screen.getByRole("group", { name: "화면 방식" }).nextElementSibling).toBe(web);
    fireEvent.click(web);
    await waitFor(() => expect(router.state.location.pathname).not.toBe("/tv"));
    expect(screen.queryByTestId("tv-stage")).not.toBeInTheDocument();
  });

  it("goes to / with the W key", async () => {
    serveTv();
    const router = openTv();
    await toBoardOne();
    const seen: string[] = [];
    const stop = router.subscribe((state) => seen.push(state.location.pathname));
    press("w");
    await waitFor(() => expect(seen[0]).toBe("/"));
    stop();
  });

  it.each([1, 2, 3, 4, 5, 6])("board %i shows no since notice with a short history [f7-33]", async (n) => {
    serveTv(shortHistoryTv);
    openTv(`/tv?board=${n}`);
    await screen.findByTestId("tv-board");
    expect(stage()).not.toHaveTextContent(SINCE_WORDS);
    expect(bigSentences(stage())).toEqual([]);
  });

  it("the combined view shows no since notice and no 90+ date with a short history [f7-33]", async () => {
    serveTv(shortHistoryTv);
    openTv("/tv?view=all");
    const all = await screen.findByTestId("tv-all");
    expect(all).not.toHaveTextContent(SINCE_WORDS);
    expect(all).not.toHaveTextContent("03-16");
    expect(bigSentences(stage())).toEqual([]);
    expect(smallFonts(stage(), 22)).toEqual([]);
  });

  it("board 1 draws the single recorded month as one bar per tool [f7-32, f7-45]", async () => {
    serveTv(shortHistoryTv);
    openTv("/tv?board=1");
    await screen.findByTestId("tv-board");
    const bars = monthBars();
    expect(bars.map((bar) => bar.textContent)).toEqual(["1212월", "1012월"]);
  });

  it.each([1, 4, 5, 6])("board %i keeps fonts at 28px or more with a short history", async (n) => {
    serveTv(shortHistoryTv);
    openTv(`/tv?board=${n}`);
    await screen.findByTestId("tv-board");
    expect(smallFonts(stage(), 28)).toEqual([]);
  });

  it("does not show since text once the history is long enough", async () => {
    serveTv();
    openTv("/tv?view=all");
    await screen.findByTestId("tv-all");
    expect(stage()).not.toHaveTextContent("부터 보입니다");
  });

  it("puts the three usage numbers of the combined view in a fixed 3-column grid that can shrink [A2-14]", async () => {
    serveTv(() => buildTv({ total: { ...buildTv().total!, items: 6564 } }));
    openTv("/tv?view=all");
    const usage = within(await screen.findByTestId("tv-all")).getByRole("region", { name: "사용량 현황" });
    const grid = within(usage).getByTestId("usage-numbers");
    expect(grid.style.gridTemplateColumns).toBe("repeat(3, minmax(0, 1fr))");
    expect(grid.style.columnGap || grid.style.gap).toBe("22px");
    expect(grid.children).toHaveLength(3);
    for (const cell of Array.from(grid.children) as HTMLElement[]) {
      expect(cell.style.minWidth).toBe("0px");
      expect(cell.style.containerType).toBe("inline-size");
      expect(cell.querySelector("[data-big]")).toHaveClass("tv-usage-number");
    }
    const tvCss = readFileSync(`${process.cwd()}/src/tv/tv.css`, "utf-8");
    expect(tvCss).toMatch(/\.tv-usage-number \{[^}]*font-size: 48px;[^}]*font-size: clamp\(32px, 24cqi, 54px\);/);
    expect(grid.children[0]).toHaveTextContent("6,564");
  });

  it("shows 1인당 n건, 최근 30일 next to the combined usage title, not as a big number", async () => {
    serveTv();
    openTv("/tv?view=all");
    const usage = within(await screen.findByTestId("tv-all")).getByRole("region", { name: "사용량 현황" });
    const note = within(usage).getByText("1인당 10건, 최근 30일");
    expect(note.parentElement).toHaveTextContent(/^사용량 현황1인당 10건, 최근 30일$/);
    expect(Number.parseFloat(note.style.fontSize)).toBeGreaterThanOrEqual(22);
    expect(within(within(usage).getByTestId("usage-numbers")).queryByText(/1인당/)).toBeNull();
  });

  it("board 2 keeps 1인당 활동 as a big number", async () => {
    serveTv();
    openTv("/tv?board=2");
    await screen.findByTestId("tv-board");
    expect(stage()).toHaveTextContent("1인당 활동");
  });

  it("board 3 has no 맡은 프로젝트 column [A2-14]", async () => {
    serveTv();
    openTv("/tv?board=3");
    await screen.findByTestId("tv-board");
    expect(stage()).not.toHaveTextContent("맡은 프로젝트");
  });
});

function emptyReclaimTv() {
  const tv = shortHistoryTv();
  return { ...tv, reclaim_total: { target: null, reclaimed: null, new: null, remaining: null, rate: null } };
}

function kpiTile(label: string) {
  const tile = screen.getByText(label, { selector: "div" }).parentElement;
  if (!tile) throw new Error(`no tile for ${label}`);
  return tile;
}

describe("round 3 null number cells", () => {
  it("board 6 shows only a big dash, no since caption and no sparkline for 회수 when reclaim_total is null [A2-13, f7-33]", async () => {
    serveTv(emptyReclaimTv);
    openTv("/tv?board=6");
    await screen.findByTestId("tv-board");
    const tile = kpiTile("회수");
    const big = tile.children[1] as HTMLElement;
    expect(big.textContent).toBe("-");
    expect(big.style.fontSize).toBe("88px");
    expect(tile).not.toHaveTextContent(SINCE_WORDS);
    expect(tile.querySelector("svg")).toBeNull();
    expect(stage()).not.toHaveTextContent(SINCE_WORDS);
    expect(bigSentences(stage())).toEqual([]);
  });

  it("the combined view shows only big dashes when reclaim_total is null [f7-33]", async () => {
    serveTv(emptyReclaimTv);
    openTv("/tv?view=all");
    const all = await screen.findByTestId("tv-all");
    const changes = within(all).getByRole("region", { name: "계정 변동" });
    const bigs = Array.from(changes.querySelectorAll("span")).filter((span) => sizeOf(span) === 54);
    expect(bigs.map((span) => span.textContent)).toEqual(["0건", "0건", "0건", "-"]);
    expect(sinceLines(changes)).toEqual([]);
    expect(changes).not.toHaveTextContent(SINCE_WORDS);
    expect(bigSentences(stage())).toEqual([]);
    expect(smallFonts(stage(), 22)).toEqual([]);
  });

  it.each([1, 4, 5, 6])("board %i puts no sentence in a big number font with a short history [A2-13]", async (n) => {
    serveTv(emptyReclaimTv);
    openTv(`/tv?board=${n}`);
    await screen.findByTestId("tv-board");
    expect(bigSentences(stage())).toEqual([]);
    expect(smallFonts(stage(), 28)).toEqual([]);
  });
});

function sinceLines(root: Element) {
  return Array.from(root.querySelectorAll("*"))
    .filter((element) => Array.from(element.childNodes).some((node) => node.nodeType === Node.TEXT_NODE && node.textContent?.includes("부터 보입니다")))
    .map((element) => element.textContent ?? "");
}

function cssColor(value: string) {
  const probe = document.createElement("i");
  probe.style.background = value;
  return probe.style.background;
}

describe("design v0.0.2 layout", () => {
  it.each(["/tv?board=1", "/tv?view=all"])("%s puts only a percent inside each ring", async (path) => {
    serveTv();
    openTv(path);
    await screen.findByTestId(path.includes("all") ? "tv-all" : "tv-board");
    const rings = Array.from(stage().querySelectorAll("[data-ring]"));
    expect(rings.length).toBeGreaterThan(0);
    const texts = rings.flatMap((ring) => Array.from(ring.querySelectorAll("text")).map((text) => text.textContent));
    expect(texts.length).toBeGreaterThan(0);
    texts.forEach((text) => expect(text).toMatch(/^(\d+%|-)$/));
  });

  it("board 1 names each tool below its ring", async () => {
    serveTv();
    openTv("/tv?board=1");
    await screen.findByTestId("tv-board");
    for (const name of ["Jira 계정 12", "Smartsheet 계정 10"]) {
      const ring = Array.from(stage().querySelectorAll("[data-ring]")).find((svg) => svg.parentElement?.lastElementChild?.textContent === name);
      expect(ring?.parentElement?.lastElementChild?.tagName).toBe("SPAN");
    }
    expect(within(stage()).getByText("14 / 22 계정 사용").closest("svg")).toBeNull();
  });

  it("board 1 has no note beside the tool cards and puts a one-line change under each number [f7-37, f7-45]", async () => {
    serveTv();
    openTv("/tv?board=1");
    await screen.findByTestId("tv-board");
    expect(within(stage()).getByText("Jira 사용률").parentElement?.children).toHaveLength(1);
    expect(stage()).not.toHaveTextContent(/직전 \d+일 대비|사용, 미사용/);
    const changes = Array.from(stage().querySelectorAll("[data-change]")) as HTMLElement[];
    expect(changes.map((change) => change.textContent)).toEqual(["▲ 1개", "▼ 2개", "▲ 1개", "▼ 2개"]);
    changes.forEach((change) => expect(change.style.whiteSpace).toBe("nowrap"));
  });

  it.each([
    ["short history", shortHistoryTv],
    ["null reclaim", emptyReclaimTv],
  ])("the combined view has no since line in any card with %s [f7-33]", async (_, build) => {
    serveTv(build);
    openTv("/tv?view=all");
    const all = await screen.findByTestId("tv-all");
    for (const region of within(all).getAllByRole("region")) {
      expect(sinceLines(region)).toEqual([]);
    }
  });

  it("the combined usage area leaves a label height above the top y value and shows 0 · middle · max", async () => {
    serveTv();
    openTv("/tv?view=all");
    const usage = within(await screen.findByTestId("tv-all")).getByRole("region", { name: "사용량 현황" });
    const area = usage.querySelector("svg") as SVGElement;
    const yLabels = Array.from(area.querySelectorAll("text")).filter((text) => text.getAttribute("text-anchor") === "end" && /^\d+$/.test(text.textContent ?? ""));
    expect(yLabels.map((text) => Number(text.textContent))).toEqual([0, 3, 7]);
    const top = Math.min(...yLabels.map((text) => Number(text.getAttribute("y"))));
    expect(top - 22).toBeGreaterThanOrEqual(22);
  });

});

describe("stage", () => {
  it.each([
    [[1920, 1080], "scale(1)"],
    [[3840, 2160], "scale(2)"],
    [[1280, 720], `scale(${1280 / 1920})`],
    [[2560, 1080], "scale(1)"],
  ] as const)("keeps the 16:9 stage at %j [A2-1]", async (size, transform) => {
    serveTv();
    openTv("/tv", { size: [size[0], size[1]] });
    await toBoardOne();
    expect(stage().style.transform).toBe(transform);
  });

  it("puts the stage under the tv token surface", async () => {
    serveTv();
    openTv("/tv");
    await toBoardOne();
    expect(stage().closest('[data-surface="tv"]')).not.toBeNull();
  });

  it("fills the width with ?fit=fill [A2-1]", async () => {
    serveTv();
    openTv("/tv?fit=fill", { size: [2560, 1080] });
    await toBoardOne();
    expect(stage().style.transform).toBe(`scale(${2560 / 1920})`);
  });

  it("draws without animation when reduced motion is set", async () => {
    serveTv();
    openTv("/tv", { reducedMotion: true });
    await toBoardOne();
    const animated = Array.from(stage().querySelectorAll("*")).filter((element) => (element as HTMLElement).style?.animation);
    expect(animated).toEqual([]);
  });

  it("stops animating when reduced motion is turned on while open", async () => {
    setViewport(1920);
    const base = window.matchMedia;
    const listeners = new Set<(event: MediaQueryListEvent) => void>();
    window.matchMedia = (query: string) => {
      const list = base(query);
      if (!query.includes("prefers-reduced-motion")) return list;
      return {
        ...list,
        addEventListener: (_type: string, listener: (event: MediaQueryListEvent) => void) => listeners.add(listener),
        removeEventListener: (_type: string, listener: (event: MediaQueryListEvent) => void) => listeners.delete(listener),
      } as MediaQueryList;
    };
    serveTv();
    mount("/tv");
    await toBoardOne();
    expect(screen.getByTestId("tv-board").style.animation).toContain("tv-fade");
    expect(listeners.size).toBeGreaterThan(0);
    act(() => listeners.forEach((listener) => listener({ matches: true } as MediaQueryListEvent)));
    press("ArrowRight");
    const animated = Array.from(stage().querySelectorAll("*")).filter((element) => (element as HTMLElement).style?.animation);
    expect(animated).toEqual([]);
  });

  it("animates the board change otherwise", async () => {
    serveTv();
    openTv("/tv");
    await toBoardOne();
    expect(screen.getByTestId("tv-board").style.animation).toContain("tv-fade");
  });
});

describe("parseTvParams", () => {
  it("reads board, boards, interval, view and fit", () => {
    const params = parseTvParams(new URLSearchParams("board=3&boards=1,2&interval=45&view=all&fit=fill"));
    expect(params).toMatchObject({ fixed: 3, boards: [1, 2], intervalMs: 45_000, all: true, fill: true, warnings: [] });
  });

  it("warns and falls back on bad values", () => {
    const params = parseTvParams(new URLSearchParams("board=9&boards=0,x&interval=abc"));
    expect(params.fixed).toBeNull();
    expect(params.boards).toEqual([1, 2, 3, 4, 5, 6]);
    expect(params.intervalMs).toBe(30_000);
    expect(params.warnings).toHaveLength(3);
  });
});


describe("short previous period [v0.0.41]", () => {
  const shortPrevTv = () => {
    const tv = buildTv();
    return { ...tv, prev: { ...tv.prev, covered: { jira: 5, smartsheet: 0 } } };
  };

  it("board 2 tags no card even when its days differ from the header [f7-32, f7-33, f7-52 수정]", async () => {
    serveTv(shortPrevTv);
    openTv("/tv?board=2");
    await screen.findByTestId("tv-board");
    expect(kpiTile("Jira 티켓")).toHaveTextContent(/▲ 8$/);
    expect(kpiTile("Smartsheet 행")).toHaveTextContent(/▲ 6$/);
    expect(kpiTile("활동 건수")).not.toHaveTextContent("(직전");
    expect(stage()).not.toHaveTextContent("직전 기록 없음");
    expect(stage()).not.toHaveTextContent("직전 30일");
  });

  it("the header names no comparison when a tool has no previous days [f7-33]", async () => {
    serveTv(shortPrevTv);
    openTv("/tv?board=1");
    await screen.findByTestId("tv-board");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(/최근 30일$/);
    expect(stage()).not.toHaveTextContent("직전 기록 없음");
  });

  it("the combined view tags no item delta even when its days differ from the header [f7-52 수정]", async () => {
    serveTv(shortPrevTv);
    openTv("/tv?view=all");
    const all = await screen.findByTestId("tv-all");
    expect(all).toHaveTextContent("▲ 8");
    expect(all).not.toHaveTextContent(/직전 \d+일/);
    expect(all).not.toHaveTextContent("직전 기록 없음");
    expect(all).not.toHaveTextContent("()");
  });
});

const RANGE_FROM = "2026-11-26";

function rangedTv() {
  const tv = buildTv();
  return {
    ...tv,
    period: { from: RANGE_FROM, to: "2026-12-17", days: 22 },
    prev: { from: "2026-11-04", to: "2026-11-25", covered: { jira: 22, smartsheet: 22 } },
  };
}

function textOf(root: Element) {
  return root.textContent ?? "";
}

describe("v0.0.5 1차 pause button [f7-19]", () => {
  it("toggles rotation from the header, freezes the progress bar without a word and keeps refreshing", async () => {
    const requests = serveTv();
    openTv();
    await toBoardOne();
    const pause = screen.getByRole("button", { name: "순환 멈춤" });
    expect(pause).toHaveTextContent("❚❚");
    expect(screen.getByRole("banner")).toContainElement(pause);
    await advance(10_000);
    const before = screen.getByRole("progressbar").getAttribute("aria-valuenow");
    expect(Number(before)).toBeGreaterThan(0);
    fireEvent.click(pause);
    const play = screen.getByRole("button", { name: "순환 재생" });
    expect(play).toHaveTextContent("▶");
    const paused = screen.getByTestId("tv-paused");
    expect(paused).toBe(screen.getByRole("progressbar"));
    expect(paused).toHaveTextContent("");
    expect(stage()).not.toHaveTextContent("멈춤");
    await advance(5_000);
    expect(paused.getAttribute("aria-valuenow")).toBe(before);
    await advance(45_000);
    await waitFor(() => expect(requests).toHaveLength(2));
    await advance(70_000);
    expect(boardNumber()).toBe("1");
    fireEvent.click(play);
    expect(screen.getByRole("progressbar")).toBeInTheDocument();
    await advance(30_000);
    expect(boardNumber()).toBe("2");
  });

  it("shares its state with the space key", async () => {
    serveTv();
    openTv();
    await toBoardOne();
    press(" ");
    expect(screen.getByRole("button", { name: "순환 재생" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "순환 재생" }));
    expect(screen.getByRole("button", { name: "순환 멈춤" })).toBeInTheDocument();
    press(" ");
    expect(screen.getByTestId("tv-paused")).toBeInTheDocument();
  });

  it("keeps the 데이터 멈춤 band while paused", async () => {
    serveTv();
    openTv();
    await toBoardOne();
    fireEvent.click(screen.getByRole("button", { name: "순환 멈춤" }));
    let calls = 0;
    server.use(
      http.get("*/api/usage/tv/", () => {
        calls += 1;
        return fail(500, "SERVER_ERROR");
      }),
    );
    await advance(60_000);
    await waitFor(() => expect(calls).toBe(1));
    await advance(60_000);
    await waitFor(() => expect(calls).toBe(2));
    await advance(61_000);
    expect(await screen.findByText(/데이터 멈춤/)).toBeInTheDocument();
  });

  it("hides the button in the combined view", async () => {
    serveTv();
    openTv("/tv?view=all");
    await screen.findByTestId("tv-all");
    expect(screen.queryByRole("button", { name: /순환 (멈춤|재생)/ })).not.toBeInTheDocument();
  });
});

describe("v0.0.5 1차 shortcut help [f7-20]", () => {
  it.each(["/tv", "/tv?view=all"])("%s shows no shortcut words on screen", async (path) => {
    serveTv();
    openTv(path);
    await (path === "/tv" ? toBoardOne() : screen.findByTestId(path.includes("all") ? "tv-all" : "tv-board"));
    expect(stage()).not.toHaveTextContent("스페이스");
    expect(stage()).not.toHaveTextContent("W 웹 화면");
    expect(stage()).not.toHaveTextContent("F 전체 화면");
  });

  it.each([
    ["?", false],
    ["/", true],
  ])("opens the table with %s (shift %s) and closes on the next key", async (key, shiftKey) => {
    serveTv();
    openTv();
    await toBoardOne();
    fireEvent.keyDown(window, { key, shiftKey });
    const help = screen.getByRole("dialog", { name: "단축키" });
    for (const row of ["A", "← →", "스페이스", "F", "W", "?"]) {
      expect(within(help).getByText(row, { selector: "kbd" })).toBeInTheDocument();
    }
    expect(smallFonts(help, 28)).toEqual([]);
    press("Shift");
    expect(screen.getByRole("dialog", { name: "단축키" })).toBeInTheDocument();
    press("ArrowRight");
    expect(screen.queryByRole("dialog", { name: "단축키" })).not.toBeInTheDocument();
    expect(boardNumber()).toBe("1");
  });

  it("closes by itself after 5 seconds", async () => {
    serveTv();
    openTv();
    await toBoardOne();
    press("?");
    await advance(4_000);
    expect(screen.getByRole("dialog", { name: "단축키" })).toBeInTheDocument();
    await advance(1_500);
    expect(screen.queryByRole("dialog", { name: "단축키" })).not.toBeInTheDocument();
  });
});

describe("v0.0.5 1차 period [f7-21, f7-22]", () => {
  const RANGED = `/tv?from=${RANGE_FROM}&to=2026-12-17`;

  it("sends from and to to the api and shows the dates in the header", async () => {
    const requests = serveTv(rangedTv);
    openTv(RANGED);
    await toBoardOne();
    const url = new URL(requests[0].url);
    expect(url.searchParams.get("from")).toBe(RANGE_FROM);
    expect(url.searchParams.get("to")).toBe("2026-12-17");
    const title = within(screen.getByRole("banner")).getByRole("heading", { level: 1 });
    expect(title.querySelector("small")?.textContent).toBe("11-26 ~ 12-17");
    expect(title).not.toHaveTextContent("최근 30일");
  });

  it("asks without a period and says 최근 30일 by default", async () => {
    const requests = serveTv();
    openTv();
    await toBoardOne();
    const url = new URL(requests[0].url);
    expect(url.search).toBe("");
    const title = within(screen.getByRole("banner")).getByRole("heading", { level: 1 });
    expect(title.querySelector("small")?.textContent).toBe("최근 30일");
  });

  it.each([
    [2, ["최근 22일"]],
    [6, ["최근 22일"]],
    [4, []],
  ])("board %i follows the period days", async (n, texts) => {
    serveTv(rangedTv);
    openTv(`${RANGED}&board=${n}`);
    await screen.findByTestId("tv-board");
    for (const text of texts) expect(stage()).toHaveTextContent(text);
    expect(textOf(stage())).not.toMatch(/(최근|직전) 30일/);
  });

  it("the combined view follows the period days", async () => {
    serveTv(rangedTv);
    openTv(`${RANGED}&view=all`);
    const all = await screen.findByTestId("tv-all");
    expect(within(all).getByRole("region", { name: "사용량 현황" })).toHaveTextContent("최근 22일");
    const people = within(all).getByRole("region", { name: "미사용자" });
    expect(textOf(all).replace(textOf(people), "")).not.toMatch(/(최근|직전) 30일/);
  });

  it("the combined 미사용자 head counts from today whatever the period [f4-33, f7-48]", async () => {
    serveTv(rangedTv);
    openTv(`${RANGED}&view=all`);
    const cell = within(await screen.findByTestId("tv-all")).getByRole("region", { name: "미사용자" });
    expect(cell).toHaveTextContent("최근 30일");
    expect(cell).not.toHaveTextContent(/22일/);
  });

  it("names the dates when the period does not end today", async () => {
    serveTv(() => ({ ...rangedTv(), period: { from: "2026-12-01", to: "2026-12-10", days: 10 } }));
    openTv("/tv?from=2026-12-01&to=2026-12-10&board=2");
    await screen.findByTestId("tv-board");
    expect(stage()).toHaveTextContent("12-01 ~ 12-10");
    expect(stage()).not.toHaveTextContent("최근 10일");
  });

  it("says the period is wrong on a 400", async () => {
    server.use(http.get("*/api/usage/tv/", () => fail(400, "INVALID_PERIOD", "기간이 올바르지 않습니다")));
    openTv("/tv?from=2026-12-22&to=2026-12-01");
    expect(await screen.findByRole("heading", { name: "TV 주소의 기간이 잘못되었습니다" })).toBeInTheDocument();
    expect(stage()).toHaveTextContent("기간이 올바르지 않습니다");
    expect(stage()).not.toHaveTextContent("20초마다 다시 시도합니다");
  });

  it.each([
    ["/tv", ""],
    [RANGED, `?from=${RANGE_FROM}&to=2026-12-17`],
  ])("W from %s goes to / in the same window with the period", async (path, search) => {
    serveTv(rangedTv);
    const router = openTv(path);
    await toBoardOne();
    const seen: string[] = [];
    const stop = router.subscribe((state) => seen.push(`${state.location.pathname}${state.location.search}`));
    press("w");
    await waitFor(() => expect(seen[0]).toBe(`/${search}`));
    stop();
  });

  it("the 웹 화면 button takes the same address as W", async () => {
    serveTv(rangedTv);
    const router = openTv(RANGED);
    await toBoardOne();
    const seen: string[] = [];
    const stop = router.subscribe((state) => seen.push(`${state.location.pathname}${state.location.search}`));
    fireEvent.click(screen.getByRole("button", { name: "웹 화면" }));
    await waitFor(() => expect(seen[0]).toBe(`/?from=${RANGE_FROM}&to=2026-12-17`));
    stop();
  });

  it("treats an empty from and to as no period", async () => {
    serveTv();
    const router = openTv("/tv?from=&to=");
    await toBoardOne();
    expect(stage()).toHaveTextContent("최근 30일");
    const seen: string[] = [];
    const stop = router.subscribe((state) => seen.push(`${state.location.pathname}${state.location.search}`));
    press("w");
    await waitFor(() => expect(seen[0]).toBe("/"));
    stop();
  });

  it("W works while a Korean input method is on", async () => {
    serveTv();
    const router = openTv();
    await toBoardOne();
    const seen: string[] = [];
    const stop = router.subscribe((state) => seen.push(state.location.pathname));
    fireEvent.keyDown(window, { key: "ㅈ", code: "KeyW" });
    await waitFor(() => expect(seen[0]).toBe("/"));
    stop();
  });
});

describe("v0.0.5 1차 space key limits [f7-19]", () => {
  it("does not pause the combined view, so A comes back rotating", async () => {
    serveTv();
    openTv("/tv?view=all");
    await screen.findByTestId("tv-all");
    press(" ");
    press("a");
    expect(screen.getByRole("button", { name: "순환 멈춤" })).toBeInTheDocument();
    await advance(45_000);
    await screen.findByTestId("tv-board");
    expect(screen.queryByTestId("tv-paused")).toBeNull();
  });

  it("does not show 멈춤 on a fixed board", async () => {
    serveTv();
    openTv("/tv?board=4");
    await screen.findByTestId("tv-board");
    press(" ");
    expect(screen.queryByTestId("tv-paused")).toBeNull();
  });

  it("ignores a held space key", async () => {
    serveTv();
    openTv();
    await toBoardOne();
    press(" ");
    fireEvent.keyDown(window, { key: " ", repeat: true });
    expect(screen.getByRole("button", { name: "순환 재생" })).toBeInTheDocument();
  });
});

describe("v0.0.5 1차 combined layout [f7-23]", () => {
  it("has no footer line, so the combined grid takes the freed height", async () => {
    serveTv();
    openTv("/tv?view=all");
    await screen.findByTestId("tv-all");
    expect(stage()).not.toHaveTextContent("한 화면 대시보드");
    expect(stage()).not.toHaveTextContent("20초 갱신");
    expect(stage().querySelector("footer")).toBeNull();
  });
});

describe("v0.0.5 1차 event line [f7-24]", () => {
  it("board 6 draws 생성, 수정, 삭제, 보유 계정 left to right with arrows between and no ribbons [f7-24, f7-50]", async () => {
    const base = buildTv();
    serveTv(() => ({
      ...base,
      events: {
        ...base.events,
        totals: { added: 4, changed: 2, removed: 1 },
        by_tool: { jira: { added: 3, changed: 0, removed: 1 }, smartsheet: { added: 1, changed: 2, removed: 0 } },
      },
    }));
    openTv("/tv?board=6");
    const line = await screen.findByTestId("event-line");
    const boxes = Array.from(line.querySelectorAll("[data-box]"));
    expect(boxes.map((box) => box.getAttribute("data-box"))).toEqual(["added", "changed", "removed", "pool"]);
    const xs = boxes.map((box) => Number(box.getAttribute("x")));
    expect([...xs].sort((a, b) => a - b)).toEqual(xs);
    expect(line.querySelectorAll("[data-arrow]")).toHaveLength(3);
    expect(line.querySelectorAll("path[opacity]")).toHaveLength(0);
    const heights = boxes.slice(0, 3).map((box) => Number(box.getAttribute("height")));
    expect(heights[0] / heights[1]).toBeCloseTo(2);
    expect(heights[1] / heights[2]).toBeCloseTo(2);
    for (const text of ["생성 4", "수정 2", "삭제 1", "Jira 3", "Smartsheet 1", "Jira 0", "Smartsheet 2"]) {
      expect(within(line).getAllByText(text).length).toBeGreaterThan(0);
    }
    expect(line).not.toHaveTextContent("지금 계정");
    expect(screen.queryByTestId("event-flow")).not.toBeInTheDocument();
  });

  it("keeps the old ribbon flow in the code but unused", () => {
    const dir = `${process.cwd()}/src/tv/boards`;
    expect(readFileSync(`${dir}/EventFlow.tsx`, "utf-8")).toContain("export function EventFlow");
    for (const file of ["EventsBoard.tsx", "AllView.tsx"]) {
      expect(readFileSync(`${dir}/${file}`, "utf-8")).not.toMatch(/from "\.\/EventFlow"/);
    }
  });
});

describe("v0.0.5 1차 words [f7-18, f7-25]", () => {
  it.each([
    ["/tv?board=1", null],
    ["/tv?board=2", null],
    ["/tv?board=4", null],
    ["/tv?board=5", null],
    ["/tv?board=5", syntheticMoney],
    ["/tv?board=3", null],
    ["/tv?board=6", null],
    ["/tv?view=all", null],
    ["/tv?view=all", syntheticMoney],
  ] as const)("%s has no 좌석 (money %o)", async (path, money) => {
    serveTv(() => buildTv({ money }));
    openTv(path);
    await screen.findByTestId(path.includes("all") ? "tv-all" : "tv-board");
    expect(textOf(document.body)).not.toContain("좌석");
  });

  it("shows the masked names from the response as they are", async () => {
    serveTv();
    openTv("/tv?board=6");
    await screen.findByTestId("tv-board");
    expect(stage()).toHaveTextContent("가○수");
    expect(stage()).toHaveTextContent("BO***b");
  });
});

describe("v0.0.5 2차 login line [f7-27, f5-2차-6]", () => {
  it("shows no login name on the rotation footer [f7-37, f7-52]", async () => {
    serveTv();
    openTv();
    await toBoardOne();
    expect(screen.getByRole("contentinfo")).not.toHaveTextContent("김○수");
    expect(screen.getByRole("contentinfo")).not.toHaveTextContent("최근 로그인");
  });

  it("is not on the combined view", async () => {
    serveTv();
    openTv("/tv?view=all");
    await screen.findByTestId("tv-all");
    expect(screen.queryByTestId("tv-login")).toBeNull();
    expect(stage()).not.toHaveTextContent("최근 로그인");
  });

  it("tells screen readers the frozen progress bar is paused [review M6]", async () => {
    serveTv();
    openTv();
    await toBoardOne();
    expect(screen.getByRole("progressbar")).not.toHaveAttribute("aria-valuetext");
    fireEvent.click(screen.getByRole("button", { name: "순환 멈춤" }));
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuetext", "멈춤");
    expect(stage()).not.toHaveTextContent("멈춤");
  });
});

describe("v0.0.5.2 board names [f7-29]", () => {
  it.each(["/tv", "/tv?view=all"])("%s never shows the old names", async (path) => {
    serveTv();
    openTv(path);
    await (path === "/tv" ? toBoardOne() : screen.findByTestId(path.includes("all") ? "tv-all" : "tv-board"));
    const rounds = path.includes("all") ? 1 : 6;
    for (let board = 0; board < rounds; board += 1) {
      expect(stage()).not.toHaveTextContent(/이용자 현황|개인별 현황|변동 현황|미사용 현황/);
      press("ArrowRight");
    }
  });
});

describe("v0.0.5.4 change reasons [f7-26]", () => {
  const withReasons = () => {
    const base = buildTv();
    return {
      ...base,
      events: {
        ...base.events,
        totals: { added: 1, changed: 11, removed: 1 },
        changed_by_reason: { ...noReasons, inactive: 5, reactivated: 1, seat_changed: 2, permission: 3 },
        recent: [
          { ...base.events.recent[1], kind: "changed" as const, name: "김○수", reason: "inactive" as const },
          ...base.events.recent.slice(1),
        ],
      },
    };
  };

  it("puts the reason numbers under the 수정 box and drops zeros", async () => {
    serveTv(withReasons);
    openTv("/tv?board=6");
    const line = await screen.findByTestId("event-line");
    const reasons = within(line).getByTestId("change-reasons");
    const rows = Array.from(reasons.querySelectorAll("[data-reason]"));
    expect(rows.map((row) => row.textContent)).toEqual(["비활성화 5", "다시 활성 1", "종류 변경 2", "권한 3"]);
    expect(reasons.textContent).not.toMatch(/배정 해제|초대 거절|기타/);
    const changedBox = line.querySelector('[data-box="changed"]');
    rows.forEach((row) => {
      expect(Number(row.getAttribute("x"))).toBe(Number(changedBox?.getAttribute("x")));
      expect(row.getAttribute("font-size")).toBe("22");
    });
  });

  it("has no reason line when every reason is zero", async () => {
    const base = buildTv();
    serveTv(() => ({ ...base, events: { ...base.events, changed_by_reason: noReasons } }));
    openTv("/tv?board=6");
    const line = await screen.findByTestId("event-line");
    expect(within(line).queryByTestId("change-reasons")).not.toBeInTheDocument();
  });

  it("reads a recent line as day, name, 수정, reason", async () => {
    serveTv(withReasons);
    openTv("/tv?board=6");
    const board = await screen.findByRole("region", { name: "계정 변동" });
    const row = within(board).getAllByRole("row")[0];
    expect(row.textContent).toMatch(/김○수수정비활성화$/);
  });

  it("the combined view also shows the reason numbers", async () => {
    serveTv(withReasons);
    openTv("/tv?view=all");
    const all = await screen.findByTestId("tv-all");
    expect(within(all).getByTestId("change-reasons")).toHaveTextContent("비활성화 5");
  });
});

describe("v0.0.6.1 TV 정리 [f7-30, 32, 33, 36, 37, 39, 40]", () => {
  const twoMonthsTv = () => {
    const base = buildTv();
    const keep = (source: NonNullable<typeof base.tools.jira>) => ({
      ...source,
      seat_months: source.seat_months.map((m, i) => ({ month: m.month, value: i === 3 || i === 5 ? 10 + i : null })),
      unused_months: source.unused_months.map((m, i) => ({ month: m.month, value: i === 3 || i === 5 ? i : null })),
    });
    return { ...base, tools: { jira: keep(base.tools.jira!), smartsheet: keep(base.tools.smartsheet!) } };
  };

  it("board 4 draws only the two months that have values and their sums, with no notice [f7-32, f7-33, f7-47]", async () => {
    serveTv(twoMonthsTv);
    openTv("/tv?board=4");
    await screen.findByTestId("tv-board");
    const bars = monthBars();
    expect(bars.map((bar) => bar.querySelector("b")?.textContent)).toEqual(["26", "30"]);
    expect(bars.map((bar) => bar.lastElementChild?.textContent)).toEqual(["10월", "12월"]);
    expect(stage()).not.toHaveTextContent(SINCE_WORDS);
  });

  it.each([1, 4])("board %i shows a dash when no month has a value [f7-33]", async (n) => {
    const base = buildTv();
    const none = (source: NonNullable<typeof base.tools.jira>) => ({ ...source, seat_months: source.seat_months.map((m) => ({ month: m.month, value: null })) });
    serveTv(() => ({ ...base, tools: { jira: none(base.tools.jira!), smartsheet: none(base.tools.smartsheet!) } }));
    openTv(`/tv?board=${n}`);
    await screen.findByTestId("tv-board");
    expect(monthBars()).toEqual([]);
    const titles = n === 1 ? ["Jira 월별 계정 수", "Smartsheet 월별 계정 수"] : ["월별 계정 수", "월별 미사용 계정 비율"];
    for (const title of titles) {
      const card = within(stage()).getByText(title).parentElement as HTMLElement;
      expect(card.lastElementChild).toHaveTextContent(/^-$/);
    }
  });

  it("board 2 and the combined view start the daily chart on the first recorded day [f7-32]", async () => {
    const base = buildTv();
    serveTv(() => ({ ...base, since: { ...base.since, review: { from: "2026-12-08", since: "2027-03-08" } } }));
    openTv("/tv?board=2");
    await screen.findByTestId("tv-board");
    const labels = () => Array.from(stage().querySelectorAll("svg text")).map((text) => text.textContent).filter((text) => /^\d+\/\d+$/.test(text ?? ""));
    expect(labels()[0]).toBe("12/8");
    expect(labels()).not.toContain("11/18");
    press("a");
    expect(labels()[0]).toBe("12/8");
  });

  it("board 6 starts the daily strip on the first day changes can be seen [f7-32]", async () => {
    const base = buildTv();
    serveTv(() => ({ ...base, since: { ...base.since, events: { from: "2026-12-09", since: "2026-12-10" } } }));
    openTv("/tv?board=6");
    const board = await screen.findByRole("region", { name: "계정 변동" });
    expect(board).toHaveTextContent(/날짜별 변동.*12\/10.*12\/17$/);
    expect(board).not.toHaveTextContent("11/18");
  });

  it.each([2, 3, 5, 6])("board %i has no monthly account count [f7-36]", async (n) => {
    serveTv();
    openTv(`/tv?board=${n}`);
    await screen.findByTestId("tv-board");
    expect(stage()).not.toHaveTextContent("월별 계정 수");
  });

  it("the combined 계정 현황 cell drops the 미사용 계정 line [f7-36]", async () => {
    serveTv();
    openTv("/tv?view=all");
    const accounts = within(await screen.findByTestId("tv-all")).getByRole("region", { name: "계정 현황" });
    expect(accounts).not.toHaveTextContent("미사용 계정");
  });

  it("board 6 and the combined 계정 변동 cell count reclaimed accounts in 개 [f7-39]", async () => {
    serveTv();
    openTv("/tv?board=6");
    const board = await screen.findByRole("region", { name: "계정 변동" });
    expect(kpiTile("회수").children[1].querySelector("small")?.textContent).toBe("개");
    expect(board.children[1]).not.toHaveTextContent(/\d\s*명/);
    press("a");
    const changes = within(screen.getByTestId("tv-all")).getByRole("region", { name: "계정 변동" });
    expect(changes).toHaveTextContent("회수 대상 10개");
    expect(changes).not.toHaveTextContent(/\d\s*명/);
  });

  it("uses the v3 sizes: board title 36, card title 32, big number 88, ring number 44, combined big 54 [f7-40]", async () => {
    serveTv();
    openTv("/tv");
    await toBoardOne();
    expect(screen.getByRole("heading", { level: 2, name: "계정 현황" }).style.fontSize).toBe("36px");
    expect(within(stage()).getByText("전체 계정 사용률").style.fontSize).toBe("32px");
    const rings = Array.from(stage().querySelectorAll("[data-ring] text")).map((text) => text.getAttribute("font-size"));
    expect(rings).toEqual(["88", "44", "44"]);
    press("ArrowRight");
    expect((kpiTile("활동 건수").children[1] as HTMLElement).style.fontSize).toBe("88px");
    expect(kpiTile("활동 건수").style.height).toBe("190px");
    press("a");
    const changes = within(screen.getByTestId("tv-all")).getByRole("region", { name: "계정 변동" });
    expect(Array.from(changes.querySelectorAll("span")).filter((span) => sizeOf(span) === 54)).toHaveLength(4);
  });

  it("reads refresh and stale times from the design tokens [f7-30, f7-40]", () => {
    expect(tokens.refreshMs).toBe(60_000);
    expect(tokens.staleMs).toBe(180_000);
    expect(TV_REFRESH_MS).toBe(tokens.refreshMs);
    expect(tokens.rotation.big).toBe(88);
    expect(tokens.rotation.sub).toBe(44);
    expect(tokens.all.big).toBe(54);
    expect(tokens.all.mid).toBe(32);
  });
});

describe("v0.0.6.2 stacked monthly bars [f7-31, f7-36]", () => {
  const segments = (bar: HTMLElement) => Array.from(bar.querySelectorAll("[data-seg]")) as HTMLElement[];

  it("board 4 stacks Jira under Smartsheet each month with the sum on top [f7-31]", async () => {
    serveTv();
    openTv("/tv?board=4");
    await screen.findByTestId("tv-board");
    const bars = monthBars();
    expect(bars).toHaveLength(5);
    const base = buildTv();
    bars.forEach((bar, n) => {
      const i = n + 1;
      const jira = base.tools.jira!.seat_months[i].value!;
      const ss = base.tools.smartsheet!.seat_months[i].value!;
      expect(bar.querySelector("b")?.textContent).toBe(String(jira + ss));
      const pieces = segments(bar);
      expect(pieces.map((piece) => piece.getAttribute("data-seg"))).toEqual(["smartsheet", "jira"]);
      expect(pieces.map((piece) => cssColor(piece.style.background))).toEqual([cssColor(C.ss), cssColor(C.jira)]);
      expect(pieces.map((piece) => Number(piece.style.flexGrow))).toEqual([ss, jira]);
    });
  });

  it("leaves a 2px background gap, rounds only the top of the top piece and keeps each piece at least 4px [f7-31]", async () => {
    serveTv();
    openTv("/tv?board=4");
    await screen.findByTestId("tv-board");
    const bar = monthBars()[0];
    const stack = bar.querySelector("[data-stack]") as HTMLElement;
    expect(stack.style.gap).toBe("2px");
    expect(stack.style.background).toBe("");
    const [top, bottom] = segments(bar);
    expect(top.style.borderRadius).toBe("4px 4px 0 0");
    expect(bottom.style.borderRadius).toBe("0px");
    expect([top.style.minHeight, bottom.style.minHeight]).toEqual(["4px", "4px"]);
  });

  it("draws one color when only one tool is collected and skips a zero piece [f7-31]", async () => {
    const base = buildTv();
    const zeroSs = { ...base.tools.smartsheet!, seat_months: base.tools.smartsheet!.seat_months.map((m) => ({ month: m.month, value: m.value === null ? null : 0 })) };
    serveTv(() => ({ ...base, tools: { jira: base.tools.jira, smartsheet: zeroSs } }));
    openTv("/tv?board=4");
    await screen.findByTestId("tv-board");
    for (const bar of monthBars()) {
      const pieces = segments(bar);
      expect(pieces.map((piece) => piece.getAttribute("data-seg"))).toEqual(["jira"]);
      expect(pieces[0].style.borderRadius).toBe("4px 4px 0 0");
    }
    cleanup();
    serveTv(() => ({ ...base, tools: { jira: base.tools.jira, smartsheet: null }, total: null, seats: { ...base.seats, smartsheet: null, total: null } }));
    openTv("/tv?board=4");
    await screen.findByTestId("tv-board");
    expect(monthBars().flatMap((bar) => segments(bar).map((piece) => piece.getAttribute("data-seg")))).toEqual(Array(5).fill("jira"));
  });

  it("puts the month name outside below the bar [f7-31, v3]", async () => {
    serveTv();
    openTv("/tv?board=1");
    await screen.findByTestId("tv-board");
    const bar = monthBars()[0];
    const name = bar.lastElementChild as HTMLElement;
    expect(name.textContent).toBe("8월");
    expect(name.style.top).toBe("calc(100% + 6px)");
    expect(name.style.lineHeight).toBe("1.2");
    expect((bar.parentElement as HTMLElement).style.paddingBottom).toBe("40px");
  });

  it("writes each piece's count inside it at 28px on board 4 and 22px in the combined cell [f8-15]", async () => {
    serveTv();
    openTv("/tv?board=4");
    await screen.findByTestId("tv-board");
    const base = buildTv();
    monthBars().forEach((bar, n) => {
      const i = n + 1;
      const [ss, jira] = segments(bar);
      expect(ss.textContent).toBe(String(base.tools.smartsheet!.seat_months[i].value));
      expect(jira.textContent).toBe(String(base.tools.jira!.seat_months[i].value));
      expect((ss.firstElementChild as HTMLElement).style.fontSize).toBe("28px");
    });
    cleanup();
    serveTv();
    openTv("/tv?view=all");
    const cell = within(await screen.findByTestId("tv-all")).getByRole("region", { name: "계정 추이" });
    const [ss] = segments(monthBars(cell)[0]);
    expect((ss.firstElementChild as HTMLElement).style.fontSize).toBe("22px");
  });

  it("drops the count only from a piece lower than the text [f8-15]", () => {
    expect(pieceFits(0, 28)).toBe(true);
    expect(pieceFits(33, 28)).toBe(false);
    expect(pieceFits(34, 28)).toBe(true);
    expect(pieceFits(26, 22)).toBe(false);
    expect(pieceFits(27, 22)).toBe(true);
  });

  it("the combined 계정 추이 cell stacks the monthly account count the same way with a legend line [f7-31, f7-51]", async () => {
    serveTv();
    openTv("/tv?view=all");
    const cell = within(await screen.findByTestId("tv-all")).getByRole("region", { name: "계정 추이" });
    const bars = monthBars(cell);
    expect(bars).toHaveLength(5);
    expect(segments(bars[0]).map((piece) => piece.getAttribute("data-seg"))).toEqual(["smartsheet", "jira"]);
    expect((bars[0].parentElement as HTMLElement).style.paddingBottom).toBe("32px");
    expect(within(cell).getByTestId("tool-legend").style.fontSize).toBe("22px");
  });
});

describe("v0.0.6.3 change reasons [f7-38, f7-50]", () => {
  const withReasons = () => {
    const base = buildTv();
    return { ...base, events: { ...base.events, totals: { added: 1, changed: 5, removed: 1 }, changed_by_reason: { ...noReasons, inactive: 2, reactivated: 1, permission: 2 } } };
  };

  it("board 6 puts one 22px line per reason under the 수정 box, name faint and normal, number ink bold, no warn color [f7-38, f7-50]", async () => {
    serveTv(withReasons);
    openTv("/tv?board=6");
    const line = await screen.findByTestId("event-line");
    expect(stage()).not.toHaveTextContent(/수정 \d+ =/);
    const rows = Array.from(line.querySelectorAll("[data-reason]"));
    expect(rows.map((row) => row.textContent)).toEqual(["비활성화 2", "다시 활성 1", "권한 2"]);
    const box = line.querySelector('[data-box="changed"]')!;
    const boxBottom = Number(box.getAttribute("y")) + Number(box.getAttribute("height"));
    const ys = rows.map((row) => Number(row.getAttribute("y")));
    expect(ys[0]).toBeGreaterThan(boxBottom);
    expect(ys).toEqual([...ys].sort((a, b) => a - b));
    expect(Math.max(...ys)).toBeLessThanOrEqual(Number(line.getAttribute("height")));
    rows.forEach((row) => {
      expect(row.getAttribute("x")).toBe(box.getAttribute("x"));
      expect(row.getAttribute("font-size")).toBe("22");
      expect(row.getAttribute("fill")).toBe(C.ink3);
      expect(row.getAttribute("font-weight")).toBe("400");
      const count = row.querySelector("tspan")!;
      expect(count.getAttribute("fill")).toBe(C.ink);
      expect(count.getAttribute("font-weight")).toBe("700");
    });
    expect(rows.map((row) => row.querySelector("tspan")?.textContent)).toEqual(["2", "1", "2"]);
    expect(within(line).getByTestId("change-reasons").innerHTML).not.toMatch(new RegExp(`${C.warnInk}|${C.warn}`, "i"));
  });

  it("the combined 계정 변동 cell writes the reasons in one 22px line with bold ink numbers [f7-38, f7-51]", async () => {
    serveTv(withReasons);
    openTv("/tv?view=all");
    const reasons = within(await screen.findByTestId("tv-all")).getByTestId("change-reasons");
    expect(reasons).toHaveTextContent(/^비활성화 2, 다시 활성 1, 권한 2$/);
    expect(reasons.style.fontSize).toBe("22px");
    expect(cssColor(reasons.style.color)).toBe(cssColor(C.ink3));
    Array.from(reasons.querySelectorAll("b")).forEach((count) => expect(cssColor(count.style.color)).toBe(cssColor(C.ink)));
    expect(reasons.innerHTML).not.toMatch(new RegExp(`${C.warnInk}|${C.warn}`, "i"));
  });
});

describe("v0.0.6.4 v3 structure and words [f7-42]", () => {
  const BOARD_TITLES = ["계정 현황", "사용량 현황", "활동 상위 프로젝트", "계정 추이", "미사용자", "계정 변동"];
  const DROPPED_NOTES = [
    "막대 길이 =",
    "칸 높이 = 건수",
    "이름은 가림",
    "이름 가림",
    "두 도구 합",
    "30일 활동 없음",
    "기록이 쌓인 뒤 전체",
    "해제 계정을 신규에게",
    "지금 계정 목록에 없음",
    "회수 ÷ 회수 대상",
    "직전 30일 미사용",
    "미사용인 사람이 위로",
    "전체 목록은 로그인 화면에서",
  ];
  const sevenRecentTv = () => {
    const base = buildTv();
    const row = base.events.recent[1];
    return { ...base, events: { ...base.events, recent: Array.from({ length: 7 }, (_, i) => ({ ...row, name: `합○${i}` })) } };
  };
  const shown = async () => {
    await screen.findByRole("main");
    await waitFor(() => expect(stage().querySelector("section")).not.toBeNull());
  };

  it.each([1, 2, 3, 4, 5, 6])("board %i head has only the number and the title [drop_subtitles]", async (n) => {
    serveTv();
    openTv(`/tv?board=${n}`);
    const board = await screen.findByRole("region", { name: BOARD_TITLES[n - 1] });
    expect(board.firstElementChild?.textContent).toBe(`${n}${BOARD_TITLES[n - 1]}`);
  });

  it.each(["/tv?board=1", "/tv?board=2", "/tv?board=4", "/tv?board=5", "/tv?board=3", "/tv?board=6", "/tv?view=all"])(
    "%s has none of the dropped notes [DROP_NOTES]",
    async (path) => {
      serveTv();
      openTv(path);
      await shown();
      DROPPED_NOTES.forEach((note) => expect(stage()).not.toHaveTextContent(note));
    },
  );

  it.each(["/tv?board=2", "/tv?board=6", "/tv?view=all"])("%s with full history tags no card and names no comparison [drop_prev_tag, f7-52]", async (path) => {
    serveTv();
    openTv(path);
    await shown();
    expect(screen.getByRole("heading", { level: 1 })).not.toHaveTextContent("직전");
    const main = stage().querySelector("main") as HTMLElement;
    expect(main).toHaveTextContent(/▲ \d/);
    expect(main).not.toHaveTextContent(/\(직전 \d+일\)/);
  });

  it.each(["/tv?board=2", "/tv?board=6", "/tv?view=all"])("%s with the same short days everywhere tags no card [drop_prev_tag, f7-52]", async (path) => {
    serveTv(() => {
      const tv = buildTv();
      return { ...tv, period: { ...tv.period, days: 5 }, prev: { ...tv.prev, covered: { jira: 5, smartsheet: 5 } } };
    });
    openTv(path);
    await shown();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(/최근 5일$/);
    expect(stage().querySelector("main")).not.toHaveTextContent(/\(직전 \d+일\)/);
  });

  it("no card gets (직전 n일) even when its comparison days differ from the shortest, the delta stays [f7-52 수정]", async () => {
    const mixed = () => {
      const tv = buildTv();
      return { ...tv, prev: { ...tv.prev, covered: { jira: 5, smartsheet: 30 } } };
    };
    serveTv(mixed);
    openTv("/tv?board=2");
    await screen.findByRole("region", { name: "사용량 현황" });
    expect(kpiTile("Smartsheet 행")).toHaveTextContent(/▲ 6$/);
    expect(stage()).not.toHaveTextContent(/직전 \d+일/);
    cleanup();
    serveTv(mixed);
    openTv("/tv?board=6");
    const board = await screen.findByRole("region", { name: "계정 변동" });
    expect(board).toHaveTextContent("▲ 1건");
    expect(stage()).not.toHaveTextContent(/직전 \d+일/);
    cleanup();
    serveTv(mixed);
    openTv("/tv?view=all");
    const usage = within(await screen.findByTestId("tv-all")).getByTestId("usage-numbers");
    expect(usage).toHaveTextContent("▲ 6");
    expect(stage()).not.toHaveTextContent(/직전 \d+일/);
  });

  it("renames 많이 쓰는 곳 상위 5 and 계정 업무 흐름 and puts the period on the flow card [RETITLE, REWORD]", async () => {
    serveTv();
    openTv("/tv?board=2");
    await screen.findByRole("region", { name: "사용량 현황" });
    expect(within(stage()).getByText("활동 상위 5")).toBeInTheDocument();
    expect(stage()).not.toHaveTextContent("많이 쓰는 곳");
    cleanup();
    serveTv();
    openTv("/tv?board=6");
    await screen.findByRole("region", { name: "계정 변동" });
    expect(within(stage()).getByText("계정 변동 흐름")).toHaveTextContent(/^계정 변동 흐름최근 30일$/);
    expect(stage()).not.toHaveTextContent("계정 업무 흐름");
  });

  it.each(["/tv?board=1", "/tv?board=2", "/tv?board=4", "/tv?board=5", "/tv?board=3", "/tv?board=6", "/tv?view=all"])(
    "%s never shows 검토 대상, 많이 쓰는 곳 상위 5 or 계정 업무 흐름 [6.4 끝 기준]",
    async (path) => {
      serveTv();
      openTv(path);
      await shown();
      expect(stage()).not.toHaveTextContent(/검토 대상|많이 쓰는 곳 상위 5|계정 업무 흐름/);
    },
  );

  it("board 1 tool card has no 계정 column and no bar and names the ring Jira 계정 n [board_1, f7-45]", async () => {
    serveTv();
    openTv("/tv?board=1");
    const board = await screen.findByRole("region", { name: "계정 현황" });
    const cards = Array.from(board.children[1].children) as HTMLElement[];
    for (const [card, name] of [
      [cards[1], "Jira 계정 12"],
      [cards[3], "Smartsheet 계정 10"],
    ] as const) {
      expect(within(card).getByText(name)).toBeInTheDocument();
      expect(within(card).queryByText("계정")).toBeNull();
      expect(Array.from(card.querySelectorAll("div")).filter((el) => el.style.height === "34px")).toEqual([]);
      const row = within(card).getAllByText("사용")[0].parentElement as HTMLElement;
      expect(row.children).toHaveLength(2);
      expect(row.style.justifyContent).toBe("flex-start");
      expect(row.style.gap).toBe("59px");
    }
  });

  it("board 2 top 5 puts name and number on one line and a full-width bar below [board_2]", async () => {
    serveTv();
    openTv("/tv?board=2");
    const board = await screen.findByRole("region", { name: "사용량 현황" });
    const rows = Array.from(board.querySelectorAll("[data-top-row]")) as HTMLElement[];
    expect(rows).toHaveLength(4);
    expect((rows[0].parentElement as HTMLElement).style.gap).toBe("11px");
    rows.forEach((row) => {
      expect(row.style.display).toBe("flex");
      expect(row.style.flexWrap).toBe("wrap");
      expect(row.style.fontSize).toBe("32px");
      const [name, bar, value] = Array.from(row.children) as HTMLElement[];
      expect(name.style.flexGrow).toBe("1");
      expect(bar.style.flexBasis).toBe("100%");
      expect(bar.style.order).toBe("3");
      expect(bar.style.height).toBe("20px");
      expect(value.style.flexBasis).toBe("110px");
    });
    expect(rows[0]).toHaveTextContent("합성 단위 j132");
  });

  it("board 6 lists at most 5 recent changes with 1.2 line height badges and a chip legend [board_3]", async () => {
    serveTv(sevenRecentTv);
    openTv("/tv?board=6");
    const board = await screen.findByRole("region", { name: "계정 변동" });
    const list = within(board).getByRole("table");
    expect(list.querySelectorAll("tr")).toHaveLength(5);
    within(list).getAllByText("수정").forEach((badge) => expect(badge.style.lineHeight).toBe("1.2"));
    expect(board).not.toHaveTextContent("초록 생성, 노랑 수정, 빨강 삭제");
    const legend = within(board).getByTestId("strip-legend");
    expect(legend).toHaveTextContent(/^생성수정삭제$/);
    expect(Array.from(legend.querySelectorAll("i")).map((dot) => dot.style.background)).toEqual([C.ok, C.warn, C.bad].map(cssColor));
    expect(legend.style.fontSize).toBe("28px");
  });

  it("the combined view paints numbers ink and puts tool dots by Jira 티켓 and Smartsheet 행 [all_view]", async () => {
    serveTv();
    openTv("/tv?view=all");
    const all = await screen.findByTestId("tv-all");
    const usage = within(all).getByTestId("usage-numbers");
    Array.from(usage.querySelectorAll("[data-big]")).forEach((big) => expect((big as HTMLElement).style.color).toBe(cssColor(C.ink)));
    const dots = Array.from(usage.querySelectorAll("[data-tool-dot]")) as HTMLElement[];
    expect(dots.map((dot) => dot.style.background)).toEqual([C.jira, C.ss].map(cssColor));
    expect(dots.map((dot) => dot.parentElement?.textContent)).toEqual(["Jira 티켓", "Smartsheet 행"]);
    dots.forEach((dot) => expect(dot.style.width).toBe("15px"));
    const changes = within(all).getByRole("region", { name: "계정 변동" });
    const bigs = Array.from(changes.querySelectorAll("span")).filter((span) => sizeOf(span) === 54);
    bigs.forEach((big) => expect(big.style.color).toBe(cssColor(C.ink)));
  });

  it("deltas are written in ok-ink and bad-ink [delta_colors]", async () => {
    serveTv();
    openTv("/tv?board=1");
    const board = await screen.findByRole("region", { name: "계정 현황" });
    const changes = (Array.from(board.querySelectorAll("[data-change]")) as HTMLElement[]).filter((change) => /[▲▼]/.test(change.textContent ?? ""));
    expect(changes.length).toBeGreaterThan(0);
    changes.forEach((change) => expect([cssColor(C.okInk), cssColor(C.badInk), cssColor(C.ink3)]).toContain(change.style.color));
    press("a");
    const all = await screen.findByTestId("tv-all");
    const arrows = Array.from(all.querySelectorAll("span")).filter((span) => span.firstChild?.nodeType === Node.TEXT_NODE && /^[▲▼]/.test(span.firstChild.textContent ?? ""));
    expect(arrows.length).toBeGreaterThan(0);
    arrows.forEach((arrow) => expect([cssColor(C.okInk), cssColor(C.badInk)]).toContain(arrow.style.color));
  });

  it("has no clock in the header on the combined view and any board, no time at all [f8-14, f8-15]", async () => {
    serveTv();
    openTv();
    await screen.findByTestId("tv-all");
    expect(screen.getByRole("banner").textContent?.match(/\d\d:\d\d/g)).toBeNull();
    expect(screen.queryByTestId("tv-clock")).toBeNull();
    expect(screen.getByTestId("tv-refresh")).toBeInTheDocument();
    press("ArrowRight");
    expect(screen.getByRole("banner").textContent?.match(/\d\d:\d\d/g)).toBeNull();
    expect(screen.queryByTestId("tv-clock")).toBeNull();
  });
});

describe("v0.0.6.5 TV 재구성 [f7-44 ~ 47, 50 ~ 53]", () => {
  const NAMES = ["계정 현황", "사용량 현황", "활동 상위 프로젝트", "계정 추이", "미사용자", "계정 변동"];
  const FORBIDDEN = /돈|회수 목록|이용자|두 도구|합본|통합|\(고정\)|직전 \d+일과 비교/;
  const outsideReasons = (root: Element, min: number) =>
    smallFonts(root, min).filter((item) => !item.startsWith("text:22:") && !item.startsWith("tspan:22:"));
  const slots = (root: Element) => Array.from(root.querySelectorAll("[data-bar], [data-bar-empty]")) as HTMLElement[];
  const recordedFrom = (from: string) => () => {
    const base = buildTv();
    return { ...base, since: { ...base.since, review: { from, since: "2027-03-01" } } };
  };

  it("rotates 계정 현황, 사용량 현황, 계정 추이, 미사용자, 활동 상위 프로젝트, 계정 변동 and names them in the footer [f7-44]", async () => {
    serveTv();
    openTv();
    await toBoardOne();
    for (let n = 1; n <= 6; n += 1) {
      expect(boardNumber()).toBe(String(n));
      expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent(NAMES[n - 1]);
      expect(screen.getByTestId("tv-board-name")).toHaveTextContent(`순환 ${n} / 6 ${NAMES[n - 1]}`);
      await advance(30_000);
    }
  });

  it.each(["/tv?board=1", "/tv?board=2", "/tv?board=4", "/tv?board=5", "/tv?board=3", "/tv?board=6", "/tv?view=all"])(
    "%s has no 돈, 회수 목록, 이용자, 두 도구, 합본, 통합, (고정) or 직전 n일과 비교 [끝 기준 1, 추가 2 끝 기준 1]",
    async (path) => {
      serveTv(() => buildTv({ money: syntheticMoney }));
      openTv(path);
      await screen.findByTestId(path.includes("all") ? "tv-all" : "tv-board");
      expect(textOf(stage())).not.toMatch(FORBIDDEN);
      expect(screen.queryByTestId("waterfall")).toBeNull();
      expect(screen.queryByTestId("reclaim-split")).toBeNull();
    },
  );

  it("board 1 lays out five cards on 405px, 1fr, 1.15fr with the overall ring two rows high [f7-45]", async () => {
    serveTv();
    openTv("/tv?board=1");
    const board = await screen.findByRole("region", { name: "계정 현황" });
    const grid = board.children[1] as HTMLElement;
    expect(grid.style.gridTemplateColumns).toBe("405px 1fr 1.15fr");
    expect(grid.style.gridTemplateRows).toBe("1fr 1fr");
    const cards = Array.from(grid.children) as HTMLElement[];
    expect(cards.map((card) => card.firstElementChild?.textContent)).toEqual([
      "전체 계정 사용률",
      "Jira 사용률",
      "Jira 월별 계정 수최근 6개월",
      "Smartsheet 사용률",
      "Smartsheet 월별 계정 수최근 6개월",
    ]);
    expect(cards[0].style.gridRow).toBe("span 2");
    expect(cards[0]).toHaveTextContent("14 / 22 계정 사용");
    const dots = [cards[1], cards[3]].map((card) => card.firstElementChild!.querySelector("i") as HTMLElement);
    expect(dots.map((dot) => dot.style.background)).toEqual([C.jira, C.ss].map(cssColor));
    dots.forEach((dot) => expect(dot.style.borderRadius).toBe("50%"));
    expect(within(cards[1]).getByText("Jira 계정 12")).toBeInTheDocument();
    expect(within(cards[3]).getByText("Smartsheet 계정 10")).toBeInTheDocument();
  });

  it("board 1 writes the changes in 개 [f7-45, 끝 기준 2]", async () => {
    serveTv();
    openTv("/tv?board=1");
    await screen.findByRole("region", { name: "계정 현황" });
    const changes = Array.from(stage().querySelectorAll("[data-change]")) as HTMLElement[];
    expect(changes.map((change) => change.textContent)).toEqual(["▲ 1개", "▼ 2개", "▲ 1개", "▼ 2개"]);
  });

  it("board 1 draws each tool's months in its own color on six fixed slots, value 28px on top, empty month name only [f7-45]", async () => {
    serveTv();
    openTv("/tv?board=1");
    const board = await screen.findByRole("region", { name: "계정 현황" });
    const base = buildTv();
    const card = (title: string) => within(board).getByText(title).parentElement as HTMLElement;
    for (const [title, tool, color] of [
      ["Jira 월별 계정 수", "jira", C.jira],
      ["Smartsheet 월별 계정 수", "smartsheet", C.ss],
    ] as const) {
      const all = slots(card(title));
      expect(all.map((slot) => slot.lastElementChild?.textContent)).toEqual(["7월", "8월", "9월", "10월", "11월", "12월"]);
      expect(all[0].hasAttribute("data-bar-empty")).toBe(true);
      expect(all[0].querySelector("b")).toBeNull();
      expect(all[0].querySelector("i")).toBeNull();
      const bars = monthBars(card(title));
      expect(bars.map((bar) => bar.querySelector("b")?.textContent)).toEqual(
        base.tools[tool]!.seat_months.slice(1).map((m) => String(m.value)),
      );
      bars.forEach((bar) => {
        expect((bar.querySelector("b") as HTMLElement).style.fontSize).toBe("28px");
        expect(bar.querySelector("[data-stack]")).toBeNull();
        expect((bar.querySelector("i") as HTMLElement).style.background).toBe(cssColor(color));
      });
    }
  });

  it("board 4 shows 보유 계정 by tool, 누적 해제 계정 and 재사용 계정 with 신규 [f7-47]", async () => {
    serveTv();
    openTv("/tv?board=4");
    const board = await screen.findByRole("region", { name: "계정 추이" });
    const tiles = Array.from(board.children[1].children) as HTMLElement[];
    expect(tiles.map((tile) => tile.firstElementChild?.textContent)).toEqual(["보유 계정", "누적 해제 계정", "재사용 계정"]);
    expect(tiles.map((tile) => tile.children[1].textContent)).toEqual(["22개", "8개", "1개"]);
    expect(tiles[0].querySelector("[data-kpi-row]")).toHaveTextContent(/^Jira 12\s*Smartsheet 10$/);
    expect(tiles[1].querySelector("[data-kpi-row]")).not.toHaveTextContent(/\S/);
    expect(tiles[2].querySelector("[data-kpi-row]")).toHaveTextContent(/^신규 2개$/);
  });

  it("board 4 shows a dash and an empty line when 재사용 and 신규 are not known yet [f7-33, f7-47]", async () => {
    serveTv(emptyReclaimTv);
    openTv("/tv?board=4");
    await screen.findByRole("region", { name: "계정 추이" });
    expect(kpiTile("재사용 계정").children[1].textContent).toBe("-");
    expect(kpiTile("재사용 계정").querySelector("[data-kpi-row]")).not.toHaveTextContent(/\S/);
  });

  it("board 4 stacks 월별 계정 수 on six fixed slots with a Jira, Smartsheet legend in the head [f7-47]", async () => {
    serveTv();
    openTv("/tv?board=4");
    const board = await screen.findByRole("region", { name: "계정 추이" });
    const card = within(board).getByText("월별 계정 수").parentElement as HTMLElement;
    expect(card.firstElementChild).toHaveTextContent(/^월별 계정 수\s*Jira\s*Smartsheet$/);
    expect(slots(card)).toHaveLength(6);
    const bars = monthBars(card);
    expect(bars.map((bar) => bar.querySelector("b")?.textContent)).toEqual(["32", "30", "28", "26", "24"]);
    expect(Array.from(bars[0].querySelectorAll("[data-seg]")).map((piece) => piece.getAttribute("data-seg"))).toEqual(["smartsheet", "jira"]);
  });

  it("board 4 draws 월별 미사용 계정 비율 as one line per tool ending in the last value [f7-47, 끝 기준 2]", async () => {
    serveTv();
    openTv("/tv?board=4");
    const board = await screen.findByRole("region", { name: "계정 추이" });
    const card = within(board).getByText("월별 미사용 계정 비율").parentElement as HTMLElement;
    expect(card.firstElementChild).toHaveTextContent(/^월별 미사용 계정 비율미사용 ÷ 보유, %$/);
    const chart = within(card).getByTestId("ratio-lines");
    const base = buildTv();
    for (const [tool, color] of [
      ["jira", C.jira],
      ["smartsheet", C.ss],
    ] as const) {
      const lines = Array.from(chart.querySelectorAll(`polyline[data-series="${tool}"]`));
      expect(lines).toHaveLength(1);
      expect(lines[0].getAttribute("stroke")).toBe(color);
      expect(lines[0].getAttribute("stroke-width")).toBe("5");
      expect(chart.querySelectorAll(`circle[data-series="${tool}"]`)).toHaveLength(5);
      chart.querySelectorAll(`circle[data-series="${tool}"]`).forEach((dot) => expect(dot.getAttribute("r")).toBe("7"));
      const last = base.tools[tool]!;
      const expected = Math.round((last.unused_months[5].value! / last.seat_months[5].value!) * 100);
      const label = chart.querySelector(`[data-last="${tool}"]`) as SVGTextElement;
      expect(label.textContent).toBe(`${expected}%`);
      expect(label.getAttribute("font-size")).toBe("32");
      expect(label.getAttribute("font-weight")).toBe("700");
      expect(label.getAttribute("fill")).toBe(C.ink);
    }
    const ticks = Array.from(chart.querySelectorAll("[data-tick]")).map((tick) => tick.textContent);
    expect(ticks).toEqual(["0", "25", "50", "75", "100"]);
    const months = Array.from(chart.querySelectorAll("[data-month]")).map((month) => month.textContent);
    expect(months).toEqual(["7월", "8월", "9월", "10월", "11월", "12월"]);
  });

  it("board 4 keeps the two last values apart when the lines end close together [f7-47]", async () => {
    const base = buildTv();
    const same = (source: NonNullable<typeof base.tools.jira>) => ({
      ...source,
      seat_months: source.seat_months.map((m) => ({ month: m.month, value: 10 })),
      unused_months: source.unused_months.map((m) => ({ month: m.month, value: 2 })),
    });
    serveTv(() => ({ ...base, tools: { jira: same(base.tools.jira!), smartsheet: same(base.tools.smartsheet!) } }));
    openTv("/tv?board=4");
    const chart = await screen.findByTestId("ratio-lines");
    const ys = ["jira", "smartsheet"].map((tool) => Number(chart.querySelector(`[data-last="${tool}"]`)?.getAttribute("y")));
    expect(Math.abs(ys[0] - ys[1])).toBeGreaterThanOrEqual(32);
  });

  it("board 4 and board 6 keep a line under every number card so the numbers stay level [f7-47, f7-50]", async () => {
    serveTv(emptyReclaimTv);
    openTv("/tv?board=4");
    const board = await screen.findByRole("region", { name: "계정 추이" });
    const tiles = Array.from(board.children[1].children) as HTMLElement[];
    tiles.forEach((tile) => expect(tile.querySelector("[data-kpi-row]")).not.toBeNull());
    cleanup();
    serveTv(emptyReclaimTv);
    openTv("/tv?board=6");
    await screen.findByRole("region", { name: "계정 변동" });
    expect(kpiTile("회수").querySelector("[data-kpi-row]")).not.toBeNull();
  });

  it("board 4 breaks the line where seats or unused is null [f7-47, 끝 기준 2]", async () => {
    const base = buildTv();
    const gap = { ...base.tools.jira!, unused_months: base.tools.jira!.unused_months.map((m, i) => ({ month: m.month, value: i === 3 ? null : m.value })) };
    serveTv(() => ({ ...base, tools: { ...base.tools, jira: gap } }));
    openTv("/tv?board=4");
    const chart = await screen.findByTestId("ratio-lines");
    expect(chart.querySelectorAll('polyline[data-series="jira"]')).toHaveLength(2);
    expect(chart.querySelectorAll('circle[data-series="jira"]')).toHaveLength(4);
    expect(chart.querySelectorAll('polyline[data-series="smartsheet"]')).toHaveLength(1);
  });

  it("board 6 has 생성, 수정, 삭제 and 회수 with 회수율 and 회수 대상 under it [f7-50]", async () => {
    serveTv();
    openTv("/tv?board=6");
    const board = await screen.findByRole("region", { name: "계정 변동" });
    const tiles = Array.from(board.children[1].children) as HTMLElement[];
    expect(tiles.map((tile) => tile.firstElementChild?.textContent)).toEqual(["생성", "수정", "삭제", "회수"]);
    expect(tiles[3].children[1].textContent).toBe("4개");
    expect(tiles[3].querySelector("[data-kpi-row]")).toHaveTextContent(/^회수율 40%\s*회수 대상 10개$/);
  });

  it("board 6 shows only a dash for 회수 when reclaim is not known [f7-33, f7-50]", async () => {
    serveTv(emptyReclaimTv);
    openTv("/tv?board=6");
    await screen.findByRole("region", { name: "계정 변동" });
    expect(kpiTile("회수").children[1].textContent).toBe("-");
    expect(kpiTile("회수").querySelector("[data-kpi-row]")).not.toHaveTextContent(/\S/);
  });

  it("board 6 ends the flow in a 보유 계정 box and writes the reasons 22px, name faint and normal, number ink bold [f7-50 수정]", async () => {
    const base = buildTv();
    serveTv(() => ({ ...base, events: { ...base.events, totals: { added: 1, changed: 5, removed: 1 }, changed_by_reason: { ...noReasons, inactive: 2, permission: 3 } } }));
    openTv("/tv?board=6");
    const line = await screen.findByTestId("event-line");
    expect(Array.from(line.querySelectorAll("[data-box]")).map((box) => box.getAttribute("data-box"))).toEqual(["added", "changed", "removed", "pool"]);
    expect(line.querySelectorAll("[data-arrow]")).toHaveLength(3);
    expect(line).toHaveTextContent("보유 계정22");
    expect(line).not.toHaveTextContent("지금 계정");
    const rows = Array.from(line.querySelectorAll("[data-reason]"));
    expect(rows.map((row) => row.textContent)).toEqual(["비활성화 2", "권한 3"]);
    rows.forEach((row) => {
      expect(row.getAttribute("font-size")).toBe("22");
      expect(row.getAttribute("fill")).toBe(C.ink3);
      expect(row.getAttribute("font-weight")).toBe("400");
      expect(row.querySelector("tspan[font-weight='700']")?.getAttribute("fill")).toBe(C.ink);
    });
  });

  it.each([1, 2, 3, 4, 5, 6])("board %i has no font under 28px except the 22px reason lines [끝 기준 8]", async (n) => {
    const base = buildTv();
    serveTv(() => ({ ...base, events: { ...base.events, changed_by_reason: { ...noReasons, inactive: 2 } } }));
    openTv(`/tv?board=${n}`);
    await screen.findByTestId("tv-board");
    expect(outsideReasons(stage(), 28)).toEqual([]);
    const reasons = stage().querySelector("[data-testid='change-reasons']");
    if (reasons) expect(smallFonts(reasons, 22)).toEqual([]);
  });

  it("the combined view puts 계정 현황 4, 사용량 현황 5, 계정 추이 3 over 미사용자 4, 활동 상위 프로젝트 5, 계정 변동 3 without number badges [f7-51]", async () => {
    serveTv();
    openTv("/tv?view=all");
    const all = await screen.findByTestId("tv-all");
    const cells = Array.from(all.children) as HTMLElement[];
    const ALL_CELLS = ["계정 현황", "사용량 현황", "계정 추이", "미사용자", "활동 상위 프로젝트", "계정 변동"];
    expect(cells.map((cell) => cell.getAttribute("aria-label"))).toEqual(ALL_CELLS);
    expect(cells.map((cell) => cell.style.gridColumn)).toEqual(["span 4", "span 5", "span 3", "span 4", "span 5", "span 3"]);
    expect(all.style.gridTemplateRows).toBe("1fr 1fr");
    cells.forEach((cell, i) => expect(cell.firstElementChild?.firstChild?.textContent).toBe(ALL_CELLS[i]));
    expect(cells[0]).toHaveTextContent("전체 계정 사용률");
    expect(cells[0]).not.toHaveTextContent("미사용 계정");
    expect(cells[3].firstElementChild?.textContent).toBe("미사용자최근 30일");
    expect(cells[4].firstElementChild?.textContent).toBe("활동 상위 프로젝트상위 5, 최근 30일");
    expect(within(all).queryByTestId("event-line")).toBeNull();
    expect(smallFonts(stage(), 22)).toEqual([]);
  });

  it("the combined 계정 추이 cell stacks the monthly account count on six fixed slots with a legend line [f7-51]", async () => {
    serveTv(shortHistoryTv);
    openTv("/tv?view=all");
    const cell = within(await screen.findByTestId("tv-all")).getByRole("region", { name: "계정 추이" });
    expect(cell.firstElementChild?.textContent).toBe("계정 추이월별, 최근 6개월");
    expect(cell.children[1]).toHaveTextContent(/^Jira\s*Smartsheet$/);
    expect(slots(cell).map((slot) => slot.lastElementChild?.textContent)).toEqual(["7월", "8월", "9월", "10월", "11월", "12월"]);
    expect(monthBars(cell)).toHaveLength(1);
    expect(cell).not.toHaveTextContent(/미사용 계정|해제/);
  });

  it("the combined 계정 변동 cell shows the three kinds at 54px, the reasons in one 22px line and 회수 under a thin line [f7-51]", async () => {
    const base = buildTv();
    serveTv(() => ({ ...base, events: { ...base.events, totals: { added: 3, changed: 5, removed: 2 }, changed_by_reason: { ...noReasons, inactive: 2, reactivated: 1, permission: 2 } } }));
    openTv("/tv?view=all");
    const cell = within(await screen.findByTestId("tv-all")).getByRole("region", { name: "계정 변동" });
    const bigs = Array.from(cell.querySelectorAll("span")).filter((span) => sizeOf(span) === 54);
    expect(bigs.map((span) => span.textContent)).toEqual(["3건", "5건", "2건", "4개"]);
    const reasons = within(cell).getByTestId("change-reasons");
    expect(reasons).toHaveTextContent("비활성화 2, 다시 활성 1, 권한 2");
    expect(reasons.style.fontSize).toBe("22px");
    expect(cell).toHaveTextContent("회수율 40%");
    expect(cell).toHaveTextContent("회수 대상 10개");
    expect(cell.firstElementChild?.textContent).toBe("계정 변동최근 30일");
  });

  it("the combined 계정 변동 cell has dashes and no 회수 lines when reclaim is not known [f7-33, f7-51]", async () => {
    serveTv(emptyReclaimTv);
    openTv("/tv?view=all");
    const cell = within(await screen.findByTestId("tv-all")).getByRole("region", { name: "계정 변동" });
    expect(cell).not.toHaveTextContent(/회수율|회수 대상/);
    expect(within(cell).queryByTestId("change-reasons")).toBeNull();
  });

  it("names the modes 순환 and 전체, draws the pause button without a border and shows no (고정) [f7-52, f7-55]", async () => {
    serveTv();
    openTv("/tv");
    await toBoardOne();
    expect(screen.getByRole("group", { name: "화면 방식" })).toHaveTextContent(/^순환전체$/);
    const pause = screen.getByRole("button", { name: "순환 멈춤" });
    expect(pause.style.border).toBe("");
    fireEvent.click(screen.getByRole("button", { name: "전체" }));
    expect(screen.getByTestId("tv-all")).toBeInTheDocument();
    cleanup();
    serveTv();
    openTv("/tv?board=2");
    await screen.findByTestId("tv-board");
    expect(screen.getByTestId("tv-board-name")).toHaveTextContent(/^순환 2 \/ 6 사용량 현황$/);
  });

  it("keeps the footer text inside its 37px line so nothing reaches the 48px edge [끝 기준 8]", async () => {
    serveTv();
    openTv();
    await toBoardOne();
    const footer = screen.getByRole("contentinfo");
    expect(footer.style.height).toBe("37px");
    expect(Number(footer.style.lineHeight)).toBeGreaterThan(0);
    expect(Number(footer.style.lineHeight) * Number.parseFloat(footer.style.fontSize)).toBeLessThanOrEqual(37);
  });

  it("drops the login failure line from the footer [f7-52]", async () => {
    serveTv(() => buildTv({ login: { last: null, fail_today: 4, ok_today: 0 } }));
    openTv();
    await toBoardOne();
    expect(screen.getByRole("contentinfo")).not.toHaveTextContent("로그인 실패");
  });

  it("lists 순환 ↔ 전체 in the shortcut help [f7-52, f7-55]", async () => {
    serveTv();
    openTv();
    await toBoardOne();
    press("?");
    expect(screen.getByRole("dialog", { name: "단축키" })).toHaveTextContent("순환 ↔ 전체");
  });

  it.each([
    ["2026-12-06", "최근 12일"],
    ["2026-11-08", "최근 30일"],
  ])("with activity recorded from %s the header and the card heads say %s and nothing about the comparison [f7-52, 끝 기준 6]", async (from, word) => {
    serveTv(recordedFrom(from));
    openTv("/tv?board=2");
    await screen.findByTestId("tv-board");
    const small = within(screen.getByRole("banner")).getByRole("heading", { level: 1 }).querySelector("small");
    expect(small?.textContent).toBe(word);
    expect(within(stage()).getByText("일별 활동").parentElement).toHaveTextContent(`일별 활동${word}`);
    press("a");
    const all = screen.getByTestId("tv-all");
    expect(within(all).getByRole("region", { name: "사용량 현황" }).firstElementChild).toHaveTextContent(`1인당 10건, ${word}`);
    expect(within(all).getByRole("region", { name: "활동 상위 프로젝트" }).firstElementChild).toHaveTextContent(`상위 5, ${word}`);
    expect(within(all).getByRole("region", { name: "미사용자" }).firstElementChild).toHaveTextContent(word);
  });
});

describe("v0.0.6.5 화면 2차 [f7-48, 49, 51, 52]", () => {
  const IDLE_LABELS = ["31~60일 미사용", "61~90일 미사용", "90일 넘게 미사용", "사용 기록 없음"];
  const idleRows = (root: Element) => Array.from(root.querySelectorAll("[data-idle-row]")) as HTMLElement[];
  const idleFill = (row: Element) => row.querySelector("[data-idle-bar]") as HTMLElement;
  const wings = (root: Element, tool: string) => Array.from(root.querySelectorAll(`[data-wing="${tool}"]`)) as HTMLElement[];
  const wingBar = (wing: Element) => wing.querySelector("[data-wing-bar]") as HTMLElement;
  const card = (title: string) => within(stage()).getByText(title).parentElement as HTMLElement;
  const noPrevTv = () => {
    const base = buildTv();
    return { ...base, people: { ...base.people!, prev_unused: null } };
  };

  it("board 5 shows 미사용 인원 = total − active within 30 over 전체, 미사용 비율 and 직전 30일 대비 [f7-48, 끝 기준 3]", async () => {
    serveTv();
    openTv("/tv?board=5");
    const board = await screen.findByRole("region", { name: "미사용자" });
    const tiles = Array.from(board.children[1].children) as HTMLElement[];
    expect(tiles.map((tile) => tile.firstElementChild?.textContent)).toEqual(["미사용 인원", "미사용 비율", "직전 30일 대비"]);
    expect(tiles.map((tile) => tile.children[1].textContent)).toEqual(["5명", "33%", "−2명"]);
    expect(tiles[0].querySelector("[data-kpi-row]")).toHaveTextContent(/^전체 15명$/);
    expect(tiles[1].querySelector("[data-kpi-row]")).not.toHaveTextContent(/\S/);
    expect(tiles[2].querySelector("[data-kpi-row]")).toHaveTextContent(/^직전 7명$/);
  });

  it("board 5 writes a rise as +k명 and shows only a dash when prev_unused is null [f7-48]", async () => {
    const base = buildTv();
    serveTv(() => ({ ...base, people: { ...base.people!, prev_unused: 3 } }));
    openTv("/tv?board=5");
    await screen.findByRole("region", { name: "미사용자" });
    expect(kpiTile("직전 30일 대비").children[1].textContent).toBe("+2명");
    cleanup();
    serveTv(noPrevTv);
    openTv("/tv?board=5");
    await screen.findByRole("region", { name: "미사용자" });
    expect(kpiTile("직전 30일 대비").children[1].textContent).toBe("-");
    expect(kpiTile("직전 30일 대비").querySelector("[data-kpi-row]")).not.toHaveTextContent(/\S/);
  });

  it("board 5 splits 미사용 기간별 인원 into four bars that add up to 미사용 인원 [f7-48, 끝 기준 3]", async () => {
    serveTv();
    openTv("/tv?board=5");
    await screen.findByRole("region", { name: "미사용자" });
    const box = card("미사용 기간별 인원");
    expect(box.firstElementChild?.textContent).toBe("미사용 기간별 인원최근 30일 미사용 5명");
    const rows = idleRows(box);
    expect(rows.map((row) => row.children[0].textContent)).toEqual(IDLE_LABELS);
    const counts = rows.map((row) => row.children[2].textContent);
    expect(counts).toEqual(["1명", "1명", "2명", "1명"]);
    expect(counts.reduce((sum, text) => sum + Number.parseInt(text!, 10), 0)).toBe(5);
    expect(rows.map((row) => idleFill(row).style.width)).toEqual(["20%", "20%", "40%", "20%"]);
    expect(rows.map((row) => cssColor(idleFill(row).style.background))).toEqual([C.heat4, C.heat3, C.bad, C.inkFaint].map(cssColor));
    rows.forEach((row) => {
      expect((row.children[0] as HTMLElement).style.fontSize).toBe("28px");
      expect(cssColor((row.children[0] as HTMLElement).style.color)).toBe(cssColor(C.ink3));
      expect((row.children[1] as HTMLElement).style.height).toBe("30px");
      expect((row.children[2] as HTMLElement).style.fontSize).toBe("32px");
      expect(row.children[2].tagName).toBe("B");
    });
  });

  it("board 5 lists 장기 미사용자 with no record first, then the oldest, five rows with masked names and tool dots [f7-48, 끝 기준 3]", async () => {
    serveTv();
    openTv("/tv?board=5");
    await screen.findByRole("region", { name: "미사용자" });
    const box = card("장기 미사용자");
    expect(box.firstElementChild?.textContent).toBe("장기 미사용자상위 5");
    const table = within(box).getByRole("table");
    expect(Array.from(table.querySelectorAll("th")).map((th) => th.textContent)).toEqual(["이름", "계정", "마지막 사용", "미사용 기간"]);
    const rows = Array.from(table.querySelectorAll("tbody tr"));
    expect(rows.map((row) => Array.from(row.children).map((td) => td.textContent))).toEqual([
      ["가○나", "", "기록 없음", "-"],
      ["AB***c", "", "05-01", "230일"],
      ["다○라", "", "08-20", "119일"],
      ["DE***f", "", "10-01", "77일"],
      ["마○바", "", "11-10", "37일"],
    ]);
    rows.forEach((row) => expect(row.children[0].textContent).toMatch(/○|\*\*\*/));
    const dots = rows.map((row) => Array.from(row.children[1].querySelectorAll("i")).map((dot) => cssColor((dot as HTMLElement).style.background)));
    expect(dots[0]).toEqual([cssColor(C.jira), cssColor(C.ss)]);
    expect(dots[2]).toEqual([cssColor(C.ss)]);
    expect(stage()).not.toHaveTextContent("미사용 계정");
  });

  it("board 5 shows dashes when the people block is missing [f7-33, f7-48]", async () => {
    serveTv(() => buildTv({ people: null }));
    openTv("/tv?board=5");
    await screen.findByRole("region", { name: "미사용자" });
    expect(["미사용 인원", "미사용 비율", "직전 30일 대비"].map((label) => kpiTile(label).children[1].textContent)).toEqual(["-", "-", "-"]);
    expect(idleRows(stage())).toHaveLength(0);
    expect(within(stage()).queryByRole("table")).toBeNull();
  });

  it("board 3 counts active and all units from tools units and the inactive rest by tool [f7-49, 끝 기준 4]", async () => {
    serveTv();
    openTv("/tv?board=3");
    const board = await screen.findByRole("region", { name: "활동 상위 프로젝트" });
    const tiles = Array.from(board.children[1].children) as HTMLElement[];
    expect(tiles.map((tile) => tile.firstElementChild?.textContent)).toEqual(["활성 Jira 프로젝트", "활성 Smartsheet 시트", "비활성 프로젝트"]);
    expect(tiles.map((tile) => tile.children[1].textContent)).toEqual(["3개", "2개", "6개"]);
    expect(tiles[0].querySelector("[data-kpi-row]")).toHaveTextContent(/^전체 5개$/);
    expect(tiles[1].querySelector("[data-kpi-row]")).toHaveTextContent(/^전체 6개$/);
    expect(tiles[2].querySelector("[data-kpi-row]")).toHaveTextContent(/^Jira 2\s*Smartsheet 4$/);
    expect(cssColor((tiles[0].firstElementChild!.querySelector("i") as HTMLElement).style.background)).toBe(cssColor(C.jira));
    expect(cssColor((tiles[1].firstElementChild!.querySelector("i") as HTMLElement).style.background)).toBe(cssColor(C.ss));
  });

  it("board 3 draws 활성 비율 as two 200px rings with the rate inside and only the tool names beside [f7-49]", async () => {
    serveTv();
    openTv("/tv?board=3");
    await screen.findByRole("region", { name: "활동 상위 프로젝트" });
    const box = card("활성 비율");
    const rings = Array.from(box.querySelectorAll("svg[data-ring]"));
    expect(rings.map((ring) => ring.getAttribute("width"))).toEqual(["200", "200"]);
    expect(rings.map((ring) => ring.querySelector("text")?.textContent)).toEqual(["60%", "33%"]);
    rings.forEach((ring) => {
      expect(ring.querySelector("text")?.getAttribute("font-size")).toBe("52");
      expect(ring.querySelectorAll("circle")[1].getAttribute("stroke-width")).toBe("26");
      expect(ring.querySelectorAll("circle")[1].getAttribute("stroke-linecap")).toBe("round");
    });
    expect(textOf(box)).toBe("활성 비율60%Jira 프로젝트33%Smartsheet 시트");
  });

  it("board 3 draws 활동 상위 5 as a butterfly on one scale, ranks in the middle, Jira left, Smartsheet right [f7-49, 끝 기준 4]", async () => {
    serveTv();
    openTv("/tv?board=3");
    await screen.findByRole("region", { name: "활동 상위 프로젝트" });
    const box = card("활동 상위 5");
    expect(box.firstElementChild?.textContent).toBe("활동 상위 5최근 30일");
    expect(Array.from(box.querySelectorAll("[data-rank]")).map((rank) => rank.textContent)).toEqual(["1", "2"]);
    const left = wings(box, "jira");
    const right = wings(box, "smartsheet");
    expect(left.map((wing) => wing.textContent)).toEqual(["합성 단위 j132", "합성 단위 j216"]);
    expect(right.map((wing) => wing.textContent)).toEqual(["합성 단위 s124", "합성 단위 s212"]);
    const widths = [...left, ...right].map((wing) => Number.parseFloat(wingBar(wing).style.width));
    expect(widths).toEqual([78, 39, 58.5, 29.25]);
    expect(widths[0] / widths[2]).toBeCloseTo(32 / 24);
    expect(wingBar(left[0]).style.borderRadius).toBe("10px 0 0 10px");
    expect(wingBar(right[0]).style.borderRadius).toBe("0 10px 10px 0");
    [...left, ...right].forEach((wing) => {
      expect(wingBar(wing).style.height).toBe("30px");
      expect((wing.querySelector("[data-wing-name]") as HTMLElement).style.fontSize).toBe("28px");
      expect(cssColor((wing.querySelector("[data-wing-name]") as HTMLElement).style.color)).toBe(cssColor(C.ink));
      expect((wing.querySelector("b") as HTMLElement).style.fontSize).toBe("32px");
    });
    const rank = box.querySelector("[data-rank]") as HTMLElement;
    expect(rank.style.width).toBe("48px");
    expect(cssColor(rank.style.background)).toBe(cssColor(C.track));
  });

  it("board 3 shows dashes for a tool that failed [f7-33, f7-49]", async () => {
    const base = buildTv();
    serveTv(() => ({ ...base, tools: { ...base.tools, smartsheet: null } }));
    openTv("/tv?board=3");
    await screen.findByRole("region", { name: "활동 상위 프로젝트" });
    expect(kpiTile("활성 Smartsheet 시트").children[1].textContent).toBe("-");
    expect(kpiTile("비활성 프로젝트").children[1].textContent).toBe("2개");
    expect(kpiTile("비활성 프로젝트").querySelector("[data-kpi-row]")).toHaveTextContent(/^Jira 2$/);
    expect(wings(stage(), "smartsheet")).toHaveLength(0);
    expect(card("활성 비율").querySelectorAll("svg[data-ring] text")[1].textContent).toBe("-");
  });

  it("the combined 미사용자 cell shows 미사용 인원 and 미사용 비율 at 54px and the four bars at 22px [f7-51, 끝 기준 3]", async () => {
    serveTv();
    openTv("/tv?view=all");
    const cell = within(await screen.findByTestId("tv-all")).getByRole("region", { name: "미사용자" });
    const bigs = Array.from(cell.querySelectorAll("span")).filter((span) => sizeOf(span) === 54);
    expect(bigs.map((span) => span.textContent)).toEqual(["5명", "33%"]);
    expect(cell).toHaveTextContent("미사용 인원");
    expect(cell).toHaveTextContent("전체 15명");
    expect(cell).toHaveTextContent("미사용 비율");
    expect(cell).toHaveTextContent("직전 대비 −2명");
    const rows = idleRows(cell);
    expect(rows.map((row) => row.children[0].textContent)).toEqual(IDLE_LABELS);
    expect(rows.map((row) => row.children[2].textContent)).toEqual(["1명", "1명", "2명", "1명"]);
    rows.forEach((row) => {
      expect((row.children[0] as HTMLElement).style.fontSize).toBe("22px");
      expect((row.children[1] as HTMLElement).style.height).toBe("20px");
    });
    expect(cell).not.toHaveTextContent("미사용 계정");
    expect(smallFonts(cell, 22)).toEqual([]);
  });

  it("the combined 미사용자 cell drops the 직전 대비 line when prev_unused is null [f7-51]", async () => {
    serveTv(noPrevTv);
    openTv("/tv?view=all");
    const cell = within(await screen.findByTestId("tv-all")).getByRole("region", { name: "미사용자" });
    expect(cell).not.toHaveTextContent("직전 대비");
  });

  it("the combined 활동 상위 프로젝트 cell draws the butterfly in 22px with 14px bars on one scale [f7-51]", async () => {
    serveTv();
    openTv("/tv?view=all");
    const cell = within(await screen.findByTestId("tv-all")).getByRole("region", { name: "활동 상위 프로젝트" });
    const left = wings(cell, "jira");
    const right = wings(cell, "smartsheet");
    expect(left.map((wing) => wing.textContent)).toEqual(["32합성 단위 j1", "16합성 단위 j2"]);
    expect(right.map((wing) => wing.textContent)).toEqual(["합성 단위 s124", "합성 단위 s212"]);
    expect([...left, ...right].map((wing) => Number.parseFloat(wingBar(wing).style.width))).toEqual([100, 50, 75, 37.5]);
    [...left, ...right].forEach((wing) => expect(wingBar(wing).style.height).toBe("14px"));
    expect(Array.from(cell.querySelectorAll("[data-rank]")).map((rank) => rank.textContent)).toEqual(["1", "2"]);
    expect(smallFonts(cell, 22)).toEqual([]);
  });

  it("writes 대시보드 로그인 n회 from login.ok_today at the start of the footer [f7-52, 끝 기준 7]", async () => {
    serveTv(() => buildTv({ login: { last: { at: Date.UTC(2026, 11, 17, 4, 5), name: "김○수", role: "admin" }, fail_today: 2, ok_today: 14 } }));
    openTv();
    await toBoardOne();
    const footer = screen.getByRole("contentinfo");
    const login = within(footer).getByTestId("tv-login");
    expect(login.textContent).toBe("대시보드 로그인 14회");
    expect(footer.firstElementChild).toBe(login);
    expect(footer).not.toHaveTextContent(/김○수|실패/);
  });
});

describe("v0.0.6.6 전체 in the rotation [f7-55]", () => {
  const NAMES = ["계정 현황", "사용량 현황", "활동 상위 프로젝트", "계정 추이", "미사용자", "계정 변동"];
  const dots = () => Array.from(screen.getByRole("contentinfo").querySelectorAll("i"));

  it("names the modes 순환 and 전체 and shows 통합 and 합본 nowhere [f7-55, 추가 2 끝 기준 1]", async () => {
    serveTv();
    openTv("/tv");
    await screen.findByTestId("tv-all");
    expect(screen.getByRole("group", { name: "화면 방식" })).toHaveTextContent(/^순환전체$/);
    expect(textOf(stage())).not.toMatch(/통합|합본/);
    for (let n = 1; n <= 7; n += 1) {
      await advance(n === 1 ? 45_000 : 30_000);
      expect(textOf(stage())).not.toMatch(/통합|합본/);
    }
    fireEvent.click(screen.getByRole("button", { name: "전체" }));
    expect(screen.getByRole("button", { name: "전체" })).toHaveAttribute("aria-pressed", "true");
    expect(textOf(stage())).not.toMatch(/통합|합본/);
    press("?");
    expect(screen.getByRole("dialog", { name: "단축키" })).toHaveTextContent("순환 ↔ 전체");
    expect(textOf(stage())).not.toMatch(/통합|합본/);
  });

  it("rotates 전체 for 45 seconds, then boards 1 to 6 for 30 seconds each, then 전체 again [추가 2 끝 기준 2]", async () => {
    serveTv();
    openTv("/tv");
    await screen.findByTestId("tv-all");
    const seen = [stepShown()];
    await advance(44_000);
    expect(stepShown()).toBe("전체");
    await advance(1_000);
    seen.push(stepShown());
    for (let n = 1; n <= 6; n += 1) {
      await advance(29_000);
      expect(stepShown()).toBe(seen[seen.length - 1]);
      await advance(1_000);
      seen.push(stepShown());
    }
    expect(seen).toEqual(["전체", "1", "2", "3", "4", "5", "6", "전체"]);
  });

  it("draws 전체 in rotation like the 전체 mode, without a footer and with 순환 pressed", async () => {
    serveTv();
    openTv("/tv");
    await screen.findByTestId("tv-all");
    expect(stage().querySelector("footer")).toBeNull();
    expect(screen.getByRole("button", { name: "순환" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "전체" })).toHaveAttribute("aria-pressed", "false");
  });

  it("numbers the footer like the board badge, so board 1 is 1 / 6, and draws six dots that follow [f7-55 수정, 추가 2 끝 기준 2]", async () => {
    serveTv();
    openTv("/tv");
    await screen.findByTestId("tv-all");
    await advance(45_000);
    for (let n = 1; n <= 6; n += 1) {
      expect(screen.getByTestId("tv-board-name")).toHaveTextContent(new RegExp(`^순환 ${n} / 6 ${NAMES[n - 1]}$`));
      expect(dots()).toHaveLength(6);
      expect(dots().findIndex((dot) => dot.style.background === cssColor(C.ink))).toBe(n - 1);
      await advance(30_000);
    }
    expect(screen.getByTestId("tv-all")).toBeInTheDocument();
  });

  it("applies ?interval to the boards and 1.5 times it to 전체", async () => {
    serveTv();
    openTv("/tv?interval=40");
    await screen.findByTestId("tv-all");
    await advance(59_000);
    expect(stepShown()).toBe("전체");
    await advance(1_000);
    expect(stepShown()).toBe("1");
    await advance(39_000);
    expect(stepShown()).toBe("1");
    await advance(1_000);
    expect(stepShown()).toBe("2");
  });

  it("moves through the seven steps with the arrow keys", async () => {
    serveTv();
    openTv("/tv");
    await screen.findByTestId("tv-all");
    press("ArrowRight");
    expect(stepShown()).toBe("1");
    press("ArrowLeft");
    expect(stepShown()).toBe("전체");
    press("ArrowLeft");
    expect(stepShown()).toBe("6");
    press("ArrowRight");
    expect(stepShown()).toBe("전체");
  });

  it("pauses 전체 in rotation with the space key", async () => {
    serveTv();
    openTv("/tv");
    await screen.findByTestId("tv-all");
    press(" ");
    expect(screen.getByRole("button", { name: "순환 재생" })).toBeInTheDocument();
    await advance(120_000);
    expect(stepShown()).toBe("전체");
    press(" ");
    await advance(45_000);
    expect(stepShown()).toBe("1");
  });

  it("keeps ?board=1 fixed as 1 / 6 and ?view=all fixed", async () => {
    serveTv();
    openTv("/tv?board=1");
    await screen.findByTestId("tv-board");
    expect(screen.getByTestId("tv-board-name")).toHaveTextContent(/^순환 1 \/ 6 계정 현황$/);
    await advance(120_000);
    expect(stepShown()).toBe("1");
    cleanup();
    serveTv();
    openTv("/tv?view=all");
    await screen.findByTestId("tv-all");
    expect(screen.getByRole("button", { name: "전체" })).toHaveAttribute("aria-pressed", "true");
    await advance(120_000);
    expect(screen.getByTestId("tv-all")).toBeInTheDocument();
  });
});

describe("v0.0.6.7 사람별 업무, v0.0.7 부터 보드 4 이용자별 프로젝트 현황 [f8-6, f8-8, f8-13, f7-57]", () => {
  const PW_NAMES = ["가○나", "나○다", "다○라", "라○마", "마○바", "바○사", "사○아", "아○자", "자○차", "차○카"];
  const TOKENS = new Set([88, 54, 36, 32, 28]);

  function pwUnit(i: number, over: Partial<TvPeopleWorkUnit> = {}): TvPeopleWorkUnit {
    const stages = i % 2 === 0 ? { tool: "jira" as const, todo: 2, doing: 3, done: 5, rate: 50 } : { tool: "smartsheet" as const, todo: null, doing: null, done: null, rate: null };
    return { ...stages, name: `합성 단위 ${i + 1}`, activity: 7, ...over };
  }

  function pwPerson(i: number, over: Partial<TvPeopleWorkPerson> = {}): TvPeopleWorkPerson {
    return {
      name: PW_NAMES[i],
      activity: 120 - i * 10,
      activity_jira: 80 - i * 5,
      activity_smartsheet: 40 - i * 5,
      active_days: 20 - i,
      unit_count: 7,
      task_total: 12,
      rate: 42,
      overdue: 0,
      units: Array.from({ length: 5 }, (_, k) => pwUnit(k)),
      units_more: 2,
      ...over,
    };
  }

  function peopleWork(count = 10, over: Partial<TvPeopleWork> = {}): TvPeopleWork {
    return { days: 30, people: Array.from({ length: count }, (_, i) => pwPerson(i)), least_people: [], ...over };
  }

  const withPeople =
    (pw: TvPeopleWork = peopleWork()) =>
    () =>
      buildTv({ people_work: pw });

  const LEAST_NAMES = ["카○타", "타○파", "파○하"];
  const leastPerson = (j: number) => pwPerson(0, { name: LEAST_NAMES[j], activity: 1 + j, activity_jira: 1 + j, activity_smartsheet: 0, active_days: 1, rate: 10 + j });
  const withLeast = (count = 3) => peopleWork(10, { least_people: Array.from({ length: count }, (_, j) => leastPerson(j)) });
  const leastRows = () => Array.from(document.querySelectorAll<HTMLElement>("[data-pw-least-row]"));
  const focusName = () => screen.getByTestId("pw-focus-name").textContent;
  const currentRow = () => Array.from(document.querySelectorAll("[data-pw-row]")).findIndex((row) => row.getAttribute("aria-current") === "true");

  async function toPeopleBoard() {
    await screen.findByTestId("tv-all");
    for (let n = 0; n < 4; n += 1) press("ArrowRight");
    expect(boardNumber()).toBe("4");
  }

  it("keeps six boards and no board 7 when people_work is missing [f8-1, 끝 기준 1]", async () => {
    serveTv();
    openTv();
    await toBoardOne();
    for (let n = 1; n <= 6; n += 1) {
      expect(screen.getByTestId("tv-board-name")).toHaveTextContent(new RegExp(`^순환 ${n} / 6 `));
      await advance(30_000);
    }
    expect(stepShown()).toBe("전체");
    expect(stage()).not.toHaveTextContent("이용자별 프로젝트 현황");
  });

  it("ignores ?board=7 and ?boards=7 when people_work is missing", async () => {
    serveTv();
    openTv("/tv?board=7");
    await screen.findByTestId("tv-all");
    expect(screen.queryByText("이용자별 프로젝트 현황")).toBeNull();
    cleanup();
    serveTv();
    openTv("/tv?boards=7");
    await toBoardOne();
    expect(screen.getByRole("contentinfo").querySelectorAll("i")).toHaveLength(6);
  });

  it("rotates 전체, 1 ~ 3, 4, 5 ~ 7, 전체 and stays 8 seconds a person on board 4 whatever the interval [f8-8 TV 순환, f8-14]", async () => {
    serveTv(withPeople());
    openTv("/tv?interval=10");
    await toBoardOne();
    const seen = [stepShown()];
    for (let i = 0; i < 3; i += 1) {
      await advance(10_000);
      seen.push(stepShown());
    }
    expect(seen).toEqual(["1", "2", "3", "4"]);
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("이용자별 프로젝트 현황");
    await advance(79_000);
    expect(stepShown()).toBe("4");
    await advance(1_000);
    expect(stepShown()).toBe("5");
    for (let i = 0; i < 3; i += 1) await advance(10_000);
    expect(stepShown()).toBe("전체");
  });

  it("moves through eight steps with the arrow keys", async () => {
    serveTv(withPeople());
    openTv();
    await screen.findByTestId("tv-all");
    const seen: (string | null)[] = [];
    for (let i = 0; i < 8; i += 1) {
      press("ArrowRight");
      seen.push(stepShown());
    }
    expect(seen).toEqual(["1", "2", "3", "4", "5", "6", "7", "전체"]);
    press("ArrowLeft");
    expect(stepShown()).toBe("7");
  });

  it("shows n / 7, seven dots and 사람 n / m in the footer only on board 4", async () => {
    serveTv(withPeople());
    openTv();
    await toBoardOne();
    expect(screen.getByTestId("tv-board-name")).toHaveTextContent(/^순환 1 \/ 7 계정 현황$/);
    expect(screen.getByRole("contentinfo").querySelectorAll("i")).toHaveLength(7);
    expect(screen.queryByTestId("tv-person")).toBeNull();
    for (let n = 0; n < 3; n += 1) press("ArrowRight");
    expect(screen.getByTestId("tv-board-name")).toHaveTextContent(/^순환 4 \/ 7 이용자별 프로젝트 현황$/);
    expect(screen.getByTestId("tv-person")).toHaveTextContent(/^사람 1 \/ 10$/);
    press("ArrowRight");
    expect(screen.queryByTestId("tv-person")).toBeNull();
  });

  it("moves to the next person every 8 seconds and lights the current row [f8-6, 끝 기준 TV]", async () => {
    serveTv(withPeople());
    openTv();
    await toPeopleBoard();
    expect(focusName()).toBe("가○나");
    expect(currentRow()).toBe(0);
    await advance(7_000);
    expect(focusName()).toBe("가○나");
    await advance(1_000);
    expect(focusName()).toBe("나○다");
    expect(currentRow()).toBe(1);
    expect(screen.getByTestId("tv-person")).toHaveTextContent("사람 2 / 10");
  });

  it("shows all 10 people one by one on each visit and then goes to board 5 [f8-14]", async () => {
    serveTv(withPeople());
    openTv();
    await toBoardOne();
    const toFour = async (fromFive: boolean) => {
      if (fromFive) {
        for (let n = 0; n < 3; n += 1) await advance(30_000);
        expect(stepShown()).toBe("전체");
        await advance(45_000);
      }
      for (let n = 0; n < 3; n += 1) await advance(30_000);
    };
    const visit = async () => {
      expect(stepShown()).toBe("4");
      const names: (string | null)[] = [];
      for (let k = 0; k < 10; k += 1) {
        names.push(focusName());
        await advance(8_000);
      }
      expect(stepShown()).toBe("5");
      return names;
    };
    await toFour(false);
    expect(await visit()).toEqual(PW_NAMES.slice(0, 10));
    await toFour(true);
    expect(await visit()).toEqual(PW_NAMES.slice(0, 10));
  });

  it("stays as long as the other boards on board 4 when nobody was active [f8-14]", async () => {
    serveTv(withPeople(peopleWork(0)));
    openTv("/tv?interval=10");
    await toBoardOne();
    for (let n = 0; n < 3; n += 1) await advance(10_000);
    expect(stepShown()).toBe("4");
    await advance(9_000);
    expect(stepShown()).toBe("4");
    await advance(1_000);
    expect(stepShown()).toBe("5");
  });

  it("shows no clock on any of the seven boards, no time at all [f8-14, f8-15]", async () => {
    serveTv(withPeople());
    openTv();
    await toBoardOne();
    for (let n = 1; n <= 7; n += 1) {
      expect(boardNumber()).toBe(String(n));
      expect(screen.queryByTestId("tv-clock")).toBeNull();
      expect(screen.getByRole("banner").textContent?.match(/\d\d:\d\d/g)).toBeNull();
      press("ArrowRight");
    }
  });

  const pickRow = (index: number) => fireEvent.click(document.querySelectorAll<HTMLElement>("[data-pw-row]")[index]);

  it("shows the pressed person at once, counts 8 seconds again and goes on to the last before board 5 [f8-14]", async () => {
    serveTv(withPeople());
    openTv();
    await toBoardOne();
    for (let n = 0; n < 3; n += 1) await advance(30_000);
    expect(stepShown()).toBe("4");
    await advance(3_000);
    pickRow(5);
    expect(focusName()).toBe(PW_NAMES[5]);
    expect(currentRow()).toBe(5);
    expect(screen.getByTestId("tv-person")).toHaveTextContent("사람 6 / 10");
    await advance(7_900);
    expect(focusName()).toBe(PW_NAMES[5]);
    await advance(100);
    expect(focusName()).toBe(PW_NAMES[6]);
    await advance(24_000);
    expect(focusName()).toBe(PW_NAMES[9]);
    await advance(7_900);
    expect(stepShown()).toBe("4");
    await advance(100);
    expect(stepShown()).toBe("5");
  });

  it("shows the pressed person and stays paused when paused [f8-14]", async () => {
    serveTv(withPeople());
    openTv();
    await toPeopleBoard();
    press(" ");
    pickRow(2);
    expect(focusName()).toBe(PW_NAMES[2]);
    expect(screen.getByRole("button", { name: "순환 재생" })).toBeInTheDocument();
    await advance(30_000);
    expect(focusName()).toBe(PW_NAMES[2]);
    expect(stepShown()).toBe("4");
    press(" ");
    await advance(8_000);
    expect(focusName()).toBe(PW_NAMES[3]);
  });

  it("lets a person be pressed on ?board=4 and moves on from there [f8-14]", async () => {
    serveTv(withPeople());
    openTv("/tv?board=4");
    await screen.findByTestId("tv-board");
    await advance(5_000);
    pickRow(8);
    expect(focusName()).toBe(PW_NAMES[8]);
    await advance(8_000);
    expect(focusName()).toBe(PW_NAMES[9]);
    await advance(8_000);
    expect(focusName()).toBe(PW_NAMES[0]);
    expect(boardNumber()).toBe("4");
  });

  it("wraps to the first person when fewer than 10 people are sent", async () => {
    serveTv(withPeople(peopleWork(7)));
    openTv("/tv?board=4");
    await screen.findByTestId("tv-board");
    const names: (string | null)[] = [];
    for (let k = 0; k < 9; k += 1) {
      names.push(focusName());
      await advance(8_000);
    }
    expect(names).toEqual([...PW_NAMES.slice(0, 7), PW_NAMES[0], PW_NAMES[1]]);
    expect(screen.getByTestId("tv-person")).toHaveTextContent("사람 3 / 7");
  });

  it("keeps ?board=4 fixed and still moves the people [f8-8]", async () => {
    serveTv(withPeople());
    openTv("/tv?board=4");
    await screen.findByTestId("tv-board");
    expect(boardNumber()).toBe("4");
    await advance(56_000);
    expect(boardNumber()).toBe("4");
    expect(focusName()).toBe(PW_NAMES[7]);
    press("ArrowRight");
    expect(boardNumber()).toBe("4");
  });

  it("stops moving the people with the space key, in rotation and on ?board=4 [f8-8]", async () => {
    serveTv(withPeople());
    openTv();
    await toPeopleBoard();
    await advance(8_000);
    press(" ");
    await advance(50_000);
    expect(stepShown()).toBe("4");
    expect(focusName()).toBe("나○다");
    press(" ");
    await advance(8_000);
    expect(focusName()).toBe("다○라");
    cleanup();
    serveTv(withPeople());
    openTv("/tv?board=4");
    await screen.findByTestId("tv-board");
    press(" ");
    await advance(30_000);
    expect(focusName()).toBe("가○나");
    expect(screen.getByRole("button", { name: "순환 재생" })).toBeInTheDocument();
  });

  it("rotates only the listed boards with ?boards=2,4", async () => {
    serveTv(withPeople());
    openTv("/tv?boards=2,4");
    await screen.findByTestId("tv-all");
    press("ArrowRight");
    expect(stepShown()).toBe("2");
    press("ArrowRight");
    expect(stepShown()).toBe("4");
    expect(screen.getByRole("contentinfo").querySelectorAll("i")).toHaveLength(2);
    press("ArrowRight");
    expect(stepShown()).toBe("전체");
  });

  it("puts 활동 많은 순, the detail and 활동 적은 순 in three columns, the right list least first [f8-15 A]", async () => {
    serveTv(withPeople(withLeast()));
    openTv("/tv?board=4");
    const board = await screen.findByRole("region", { name: "이용자별 프로젝트 현황" });
    const columns = board.querySelector("[data-pw-columns]") as HTMLElement;
    expect(columns.style.gridTemplateColumns).toBe("500px 1fr 500px");
    expect(within(columns.children[0] as HTMLElement).getByText("활동 많은 순")).toBeInTheDocument();
    expect(within(columns.children[1] as HTMLElement).getByTestId("pw-focus-name")).toBeInTheDocument();
    expect(within(columns.children[2] as HTMLElement).getByText("활동 적은 순")).toBeInTheDocument();
    expect(leastRows().map((row) => row.textContent)).toEqual(["1카○타1", "2타○파2", "3파○하3"]);
    expect(leastRows().map((row) => row.getAttribute("aria-label"))).toEqual(["카○타 보기", "타○파 보기", "파○하 보기"]);
  });

  it("never rotates into the 활동 적은 순 people [f8-15 A]", async () => {
    serveTv(withPeople(withLeast()));
    openTv("/tv?board=4");
    await screen.findByTestId("tv-board");
    const names: (string | null)[] = [];
    for (let k = 0; k < 11; k += 1) {
      names.push(focusName());
      await advance(8_000);
    }
    expect(names).toEqual([...PW_NAMES, PW_NAMES[0]]);
  });

  it("shows a pressed 활동 적은 순 person for 8 seconds, then goes on with the next of 활동 많은 순 [f8-15 A, f8-14]", async () => {
    serveTv(withPeople(withLeast()));
    openTv("/tv?board=4");
    await screen.findByTestId("tv-board");
    await advance(8_000 * 2 + 3_000);
    expect(focusName()).toBe(PW_NAMES[2]);
    fireEvent.click(leastRows()[1]);
    expect(focusName()).toBe(LEAST_NAMES[1]);
    expect(leastRows()[1]).toHaveAttribute("aria-current", "true");
    expect(currentRow()).toBe(-1);
    expect(screen.getByTestId("pw-focus-line")).toHaveTextContent("활동 티켓 2건, 행 0건, 활동한 날 1 / 30일");
    await advance(7_900);
    expect(focusName()).toBe(LEAST_NAMES[1]);
    await advance(100);
    expect(focusName()).toBe(PW_NAMES[3]);
    expect(leastRows().some((row) => row.getAttribute("aria-current") === "true")).toBe(false);
    expect(currentRow()).toBe(3);
  });

  it("keeps the board for the rest of the people after a 활동 적은 순 press in rotation [f8-15 A]", async () => {
    serveTv(withPeople(withLeast()));
    openTv();
    await toBoardOne();
    for (let n = 0; n < 3; n += 1) await advance(30_000);
    expect(stepShown()).toBe("4");
    await advance(8_000 * 9 + 3_000);
    expect(focusName()).toBe(PW_NAMES[9]);
    fireEvent.click(leastRows()[0]);
    await advance(7_900);
    expect(stepShown()).toBe("4");
    expect(focusName()).toBe(LEAST_NAMES[0]);
    await advance(100);
    expect(stepShown()).toBe("5");
  });

  it("says nobody else is in 활동 적은 순 when the server sends no least_people [f8-15 A]", async () => {
    serveTv(withPeople());
    openTv("/tv?board=4");
    const board = await screen.findByRole("region", { name: "이용자별 프로젝트 현황" });
    expect(leastRows()).toHaveLength(0);
    expect(within(board).getByText("활동 적은 순")).toBeInTheDocument();
    expect(within(board).getByText("더 보일 사람이 없습니다")).toBeInTheDocument();
  });

  it("keeps board 4 with a notice when nobody was active [f8-8]", async () => {
    serveTv(withPeople(peopleWork(0, { days: 14 })));
    openTv("/tv?board=4");
    await screen.findByTestId("tv-board");
    expect(within(stage()).getByText("최근 14일에 활동한 사람이 없습니다")).toBeInTheDocument();
    expect(screen.queryByTestId("tv-person")).toBeNull();
    await advance(16_000);
    expect(boardNumber()).toBe("4");
  });

  it("keeps the person cursor when a 60 second refresh brings new numbers [f8-8, 기획 답 1]", async () => {
    let calls = 0;
    serveTv(() => {
      calls += 1;
      const pw = peopleWork();
      return buildTv({ people_work: calls >= 2 ? { ...pw, people: pw.people.map((p) => ({ ...p, activity: p.activity + calls })) } : pw });
    });
    openTv("/tv?board=4");
    await screen.findByTestId("tv-board");
    await advance(56_000);
    expect(focusName()).toBe(PW_NAMES[7]);
    await advance(4_000);
    await waitFor(() => expect(calls).toBe(2));
    expect(focusName()).toBe(PW_NAMES[7]);
    await advance(4_000);
    expect(focusName()).toBe(PW_NAMES[8]);
    expect(screen.getByTestId("tv-person")).toHaveTextContent("사람 9 / 10");
  });

  it("goes back to the first person only when a refresh leaves fewer people than the cursor [f8-8, 기획 답 1]", async () => {
    let calls = 0;
    serveTv(() => {
      calls += 1;
      return buildTv({ people_work: peopleWork(calls >= 2 ? 5 : 10) });
    });
    openTv("/tv?board=4");
    await screen.findByTestId("tv-board");
    await advance(56_000);
    expect(focusName()).toBe(PW_NAMES[7]);
    await advance(4_000);
    await waitFor(() => expect(calls).toBe(2));
    await waitFor(() => expect(focusName()).toBe(PW_NAMES[0]));
    expect(screen.getByTestId("tv-person")).toHaveTextContent("사람 1 / 5");
  });

  it("keeps the cursor when fewer people still leave its place [f8-8, 기획 답 1]", async () => {
    let calls = 0;
    serveTv(() => {
      calls += 1;
      return buildTv({ people_work: peopleWork(calls >= 2 ? 9 : 10) });
    });
    openTv("/tv?board=4");
    await screen.findByTestId("tv-board");
    await advance(56_000);
    await advance(4_000);
    await waitFor(() => expect(calls).toBe(2));
    await waitFor(() => expect(screen.getByTestId("tv-person")).toHaveTextContent("사람 8 / 9"));
    expect(focusName()).toBe(PW_NAMES[7]);
  });

  it("shrinks a number of 1,000 or more to 44px so 1,234건 is not cut [기획 답 5, f8-15]", async () => {
    serveTv(withPeople(peopleWork(1, { people: [pwPerson(0, { task_total: 1234, unit_count: 999 })] })));
    openTv("/tv?board=4");
    await screen.findByTestId("tv-board");
    const total = screen.getByTestId("pw-kpi-Jira 맡은 티켓");
    expect(total.textContent).toBe("1,234건");
    expect(total.style.fontSize).toBe("44px");
    expect(screen.getByTestId("pw-kpi-프로젝트").style.fontSize).toBe("54px");
  });

  it("lists the top 10 by activity on the left with rank, name, bar and count [f8-6 왼쪽 카드, f8-15]", async () => {
    const pw = peopleWork();
    pw.people[2] = pwPerson(2, { rate: null });
    serveTv(withPeople(pw));
    openTv("/tv?board=4");
    const board = await screen.findByRole("region", { name: "이용자별 프로젝트 현황" });
    expect(within(board).getByText("활동 많은 순")).toBeInTheDocument();
    const rows = Array.from(board.querySelectorAll("[data-pw-row]")) as HTMLElement[];
    expect(rows).toHaveLength(10);
    expect(rows[0].textContent).toBe("1가○나120");
    expect(board.querySelector("[data-pw-head-rate]")).toBeNull();
    expect(rows[2].textContent).toBe("3다○라100");
    const bars = rows.map((row) => (row.querySelector("[data-pw-bar]") as HTMLElement).style.width);
    expect(bars[0]).toBe("100%");
    expect(bars[9]).toBe("25%");
    expect(rows[0].style.background).not.toBe("");
    expect(rows[1].style.background).toBe("");
  });

  it("puts the masked name at 54px and four 54px numbers in the middle [f8-15], overdue red when 1 or more, rate - when null [f8-6 오른쪽 카드]", async () => {
    const pw = peopleWork();
    pw.people[0] = pwPerson(0, { overdue: 3, rate: null, unit_count: 4, task_total: 0, active_days: 9 });
    serveTv(withPeople(pw));
    openTv("/tv?board=4");
    await screen.findByTestId("tv-board");
    expect(screen.getByTestId("pw-focus-name").style.fontSize).toBe("54px");
    expect(screen.getByTestId("pw-focus-line")).toHaveTextContent("활동 티켓 80건, 행 40건, 활동한 날 9 / 30일");
    const value = (label: string) => screen.getByTestId(`pw-kpi-${label}`);
    expect(value("프로젝트").textContent).toBe("4개");
    expect(value("Jira 맡은 티켓").textContent).toBe("0건");
    expect(value("Jira 완료율").textContent).toBe("-");
    expect(value("Jira 기한 지남").textContent).toBe("3건");
    for (const label of ["프로젝트", "Jira 맡은 티켓", "Jira 완료율", "Jira 기한 지남"]) expect(value(label).style.fontSize).toBe("54px");
    expect(value("Jira 기한 지남").style.color).toBe(cssColor(C.bad));
    expect(value("프로젝트").style.color).not.toBe(cssColor(C.bad));
    await advance(8_000);
    expect(value("Jira 기한 지남").textContent).toBe("0건");
    expect(value("Jira 기한 지남").style.color).not.toBe(cssColor(C.bad));
  });

  it("shows - for overdue when the server sends null", async () => {
    serveTv(withPeople(peopleWork(1, { people: [pwPerson(0, { overdue: null })] })));
    openTv("/tv?board=4");
    await screen.findByTestId("tv-board");
    expect(screen.getByTestId("pw-kpi-Jira 기한 지남").textContent).toBe("-");
  });

  it("shows - for Jira 맡은 티켓, Jira 완료율 and Jira 기한 지남 and the left rate when a Smartsheet only person has null Jira numbers [f8-11 개발 판단 확인]", async () => {
    const ssOnly = pwPerson(0, { activity: 120, activity_jira: 0, activity_smartsheet: 120, task_total: null, rate: null, overdue: null, units: [pwUnit(1)], units_more: 0 });
    serveTv(withPeople(peopleWork(1, { people: [ssOnly] })));
    openTv("/tv?board=4");
    const board = await screen.findByRole("region", { name: "이용자별 프로젝트 현황" });
    const value = (label: string) => screen.getByTestId(`pw-kpi-${label}`);
    expect(value("Jira 맡은 티켓").textContent).toBe("-");
    expect(value("Jira 완료율").textContent).toBe("-");
    expect(value("Jira 기한 지남").textContent).toBe("-");
    expect(value("Jira 기한 지남").style.color).not.toBe(cssColor(C.bad));
    expect(value("프로젝트").textContent).toBe("7개");
    const row = board.querySelector("[data-pw-row]") as HTMLElement;
    expect(row.textContent).toBe("1가○나120");
  });

  it("names the four numbers so Jira 맡은 티켓, Jira 완료율 and Jira 기한 지남 read as Jira only [f8-11 표기 나눔]", async () => {
    serveTv(withPeople());
    openTv("/tv?board=4");
    await screen.findByTestId("tv-board");
    for (const label of ["프로젝트", "Jira 맡은 티켓", "Jira 완료율", "Jira 기한 지남"]) expect(screen.getByTestId(`pw-kpi-${label}`).parentElement).toHaveTextContent(label);
    expect(within(stage()).queryByText("맡은 작업")).toBeNull();
  });

  it("shows 활동 n건 at 32px or more instead of a stage bar and rate on a Smartsheet unit, and keeps the bar and rate on a Jira unit [f8-11 TV 보드 4]", async () => {
    const pw = peopleWork();
    pw.people[0] = pwPerson(0, { units: [pwUnit(0), pwUnit(1, { activity: 1234 })], units_more: 0 });
    serveTv(withPeople(pw));
    openTv("/tv?board=4");
    await screen.findByTestId("tv-board");
    const units = Array.from(document.querySelectorAll("[data-pw-unit]")) as HTMLElement[];
    expect(units[0].textContent).toBe("합성 단위 150%");
    expect(units[0].querySelectorAll("[data-pw-stage]")).toHaveLength(2);
    expect(units[1].textContent).toBe("합성 단위 2활동 1,234건");
    expect(units[1].querySelector("[data-pw-stage]")).toBeNull();
    const activity = within(units[1]).getByTestId("pw-unit-activity");
    expect(sizeOf(activity) ?? 0).toBeGreaterThanOrEqual(32);
  });

  it("lists up to 5 units with tool dot, stage bar and rate, then 그 밖 n개 and the legend [f8-6]", async () => {
    const pw = peopleWork();
    pw.people[0] = pwPerson(0, { units: [pwUnit(0, { rate: null, todo: 0, doing: 0, done: 0 }), pwUnit(2)], units_more: 0 });
    serveTv(withPeople(pw));
    openTv("/tv?board=4");
    await screen.findByTestId("tv-board");
    let units = Array.from(document.querySelectorAll("[data-pw-unit]")) as HTMLElement[];
    expect(units).toHaveLength(2);
    expect(units[0].textContent).toBe("합성 단위 1-");
    expect(units[1].textContent).toBe("합성 단위 350%");
    expect(units[1].querySelector("[data-tool-dot]")).not.toBeNull();
    const pieces = Array.from(units[1].querySelectorAll("[data-pw-stage]")) as HTMLElement[];
    expect(pieces.map((piece) => [piece.dataset.pwStage, piece.style.width])).toEqual([
      ["done", "50%"],
      ["doing", "30%"],
    ]);
    expect(screen.queryByText(/그 밖/)).toBeNull();
    await advance(8_000);
    units = Array.from(document.querySelectorAll("[data-pw-unit]")) as HTMLElement[];
    expect(units).toHaveLength(5);
    expect(within(stage()).getByText("그 밖 2개")).toBeInTheDocument();
    const legend = screen.getByTestId("pw-legend");
    expect(legend).toHaveTextContent("Jira");
    expect(legend).toHaveTextContent("Smartsheet");
    expect(legend).toHaveTextContent("Jira 막대: 밝은 칸 완료, 어두운 칸 진행 중, 빈 칸 할 일");
  });

  it("uses only the 88, 54, 36, 32, 28 sizes, nothing under 28px and nothing outside the safe area [f8-6, 끝 기준 TV]", async () => {
    serveTv(withPeople());
    openTv("/tv?board=4");
    const board = await screen.findByTestId("tv-board");
    expect(smallFonts(stage(), 28)).toEqual([]);
    const sizes = Array.from(board.querySelectorAll("*"))
      .map((element) => sizeOf(element))
      .filter((size): size is number => size !== null);
    expect(sizes.filter((size) => !TOKENS.has(size))).toEqual([]);
    expect(screen.getByTestId("tv-safe").style.inset).toBe("48px");
    const outside = Array.from(stage().children).filter((child) => child.getAttribute("data-testid") !== "tv-safe");
    expect(outside).toEqual([]);
  });

  it("shows only the masked names and no email [f8-8, 끝 기준 TV]", async () => {
    serveTv(withPeople());
    openTv("/tv?board=4");
    await screen.findByTestId("tv-board");
    for (const name of PW_NAMES) expect(stage()).toHaveTextContent(name);
    expect(stage().textContent).not.toMatch(/@/);
  });

  it("leaves the combined view without 이용자별 프로젝트 현황 [f8-6]", async () => {
    serveTv(withPeople());
    openTv("/tv?view=all");
    await screen.findByTestId("tv-all");
    expect(stage()).not.toHaveTextContent("이용자별 프로젝트 현황");
  });

  it("parses board 7 and boards with 7", () => {
    expect(parseTvParams(new URLSearchParams("board=7&boards=2,7"))).toMatchObject({ fixed: 7, boards: [2, 7], warnings: [] });
    const bad = parseTvParams(new URLSearchParams("board=8&boards=8"));
    expect(bad.fixed).toBeNull();
    expect(bad.warnings).toEqual(["boards=8 중 1~7 이 아닌 값은 뺐습니다", "board=8 는 1~7 이 아니라 순환합니다"]);
  });
});

describe("v0.0.7 순환 순서와 이용자별 프로젝트 현황 [f7-57, f7-58, f8-13]", () => {
  const ON = ["계정 현황", "사용량 현황", "활동 상위 프로젝트", "이용자별 프로젝트 현황", "계정 추이", "미사용자", "계정 변동"];
  const OFF = ["계정 현황", "사용량 현황", "활동 상위 프로젝트", "계정 추이", "미사용자", "계정 변동"];
  const NAMES = ["가○나", "나○다", "다○라", "라○마", "마○바", "바○사", "사○아", "아○자", "자○차", "차○카"];

  function person(i: number): TvPeopleWorkPerson {
    return {
      name: NAMES[i],
      activity: 120 - i * 10,
      activity_jira: 80 - i * 5,
      activity_smartsheet: 40 - i * 5,
      active_days: 20 - i,
      unit_count: 1,
      task_total: 12,
      rate: 42,
      overdue: 0,
      units: [{ tool: "jira", name: "합성 단위 1", todo: 2, doing: 3, done: 5, rate: 50, activity: 7 }],
      units_more: 0,
    };
  }

  const TOP = ["강○일", "남○이", "도○삼", "류○사", "문○오"].map((name, i) => ({ name, activity: 500 - i * 50 }));
  const LEAST = ["박○육", "서○칠", "오○팔", "장○구", "최○십"].map((name, i) => ({ name, activity: 1 + i }));

  function work(over: Partial<TvPeopleWork> = {}): TvPeopleWork {
    return { days: 30, people: Array.from({ length: 10 }, (_, i) => person(i)), least_people: [], ...over };
  }

  const usageCell = () => within(screen.getByTestId("tv-all")).getByRole("region", { name: "사용량 현황" });

  it("rotates 1 계정 현황, 2 사용량 현황, 3 활동 상위 프로젝트, 4 이용자별 프로젝트 현황, 5 계정 추이, 6 미사용자, 7 계정 변동 with n / 7 and matching heads", async () => {
    serveTv(() => buildTv({ people_work: work() }));
    openTv();
    await toBoardOne();
    for (let n = 1; n <= 7; n += 1) {
      expect(boardNumber()).toBe(String(n));
      expect(screen.getByTestId("tv-board-name")).toHaveTextContent(new RegExp(`^순환 ${n} / 7 ${ON[n - 1]}$`));
      expect(screen.getByRole("region", { name: ON[n - 1] }).firstElementChild?.textContent).toBe(`${n}${ON[n - 1]}`);
      expect(screen.getByRole("contentinfo").querySelectorAll("i")).toHaveLength(7);
      press("ArrowRight");
    }
    expect(stepShown()).toBe("전체");
  });

  it("drops 4 and pulls the rest up to n / 6 when people_work is missing", async () => {
    serveTv();
    openTv();
    await toBoardOne();
    for (let n = 1; n <= 6; n += 1) {
      expect(screen.getByTestId("tv-board-name")).toHaveTextContent(new RegExp(`^순환 ${n} / 6 ${OFF[n - 1]}$`));
      expect(screen.getByRole("region", { name: OFF[n - 1] }).firstElementChild?.textContent).toBe(`${n}${OFF[n - 1]}`);
      expect(screen.getByRole("contentinfo").querySelectorAll("i")).toHaveLength(6);
      await advance(30_000);
    }
    expect(stepShown()).toBe("전체");
    expect(stage()).not.toHaveTextContent("이용자별 프로젝트 현황");
  });

  it("opens 이용자별 프로젝트 현황 on ?board=4 with 사람 n / m and the space pause", async () => {
    serveTv(() => buildTv({ people_work: work() }));
    openTv("/tv?board=4");
    const board = await screen.findByRole("region", { name: "이용자별 프로젝트 현황" });
    expect(board.firstElementChild?.textContent).toBe("4이용자별 프로젝트 현황");
    expect(screen.getByTestId("tv-board-name")).toHaveTextContent(/^순환 4 \/ 7 이용자별 프로젝트 현황$/);
    expect(screen.getByTestId("tv-person")).toHaveTextContent(/^사람 1 \/ 10$/);
    await advance(8_000);
    expect(screen.getByTestId("tv-person")).toHaveTextContent(/^사람 2 \/ 10$/);
    press(" ");
    await advance(16_000);
    expect(screen.getByTestId("tv-person")).toHaveTextContent(/^사람 2 \/ 10$/);
    expect(boardNumber()).toBe("4");
  });

  it("stays 10 people × 8 seconds on board 4 in rotation and then goes to 5 계정 추이", async () => {
    serveTv(() => buildTv({ people_work: work() }));
    openTv("/tv?interval=10");
    await toBoardOne();
    await advance(30_000);
    expect(stepShown()).toBe("4");
    await advance(79_000);
    expect(stepShown()).toBe("4");
    await advance(1_000);
    expect(stepShown()).toBe("5");
    expect(screen.getByRole("region", { name: "계정 추이" })).toBeInTheDocument();
  });

  it("opens 계정 추이 on ?board=4 when people_work is missing", async () => {
    serveTv();
    openTv("/tv?board=4");
    const board = await screen.findByRole("region", { name: "계정 추이" });
    expect(board.firstElementChild?.textContent).toBe("4계정 추이");
    expect(screen.getByTestId("tv-board-name")).toHaveTextContent(/^순환 4 \/ 6 계정 추이$/);
    expect(screen.queryByTestId("tv-person")).toBeNull();
  });

  it("warns that board 7 was dropped and rotates when ?board=7 comes without people_work", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    serveTv();
    openTv("/tv?board=7");
    await screen.findByTestId("tv-all");
    await waitFor(() => expect(warn).toHaveBeenCalledWith("TV 주소: 이용자별 프로젝트 현황이 꺼져 있어 보드가 6 개라 보드 7 은 뺐습니다"));
    warn.mockRestore();
  });

  it("does not warn on ?board=4 without people_work, since 4 is 계정 추이 then", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    serveTv();
    openTv("/tv?board=4");
    await screen.findByRole("region", { name: "계정 추이" });
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it("keeps the combined 사용량 현황 cell as it is and shows no person name when people_work is missing", async () => {
    serveTv();
    openTv("/tv?view=all");
    await screen.findByTestId("tv-all");
    const cell = usageCell();
    expect(within(cell).getByTestId("usage-numbers")).toBeInTheDocument();
    expect(cell.querySelector("[data-active-group]")).toBeNull();
    expect(cell.textContent).not.toMatch(/○/);
  });

  it("keeps the combined 사용량 현황 cell as it is when people_work comes without top_active and least_active", async () => {
    serveTv(() => buildTv({ people_work: work() }));
    openTv("/tv?view=all");
    await screen.findByTestId("tv-all");
    const cell = usageCell();
    expect(within(cell).getByTestId("usage-numbers")).toBeInTheDocument();
    expect(cell.textContent).not.toMatch(/○/);
  });

  it("puts two HBars groups, 활동 상위 5명 and 활동 하위 5명 [f8-15], in the combined 사용량 현황 cell when both lists come", async () => {
    serveTv(() => buildTv({ people_work: work({ top_active: TOP, least_active: LEAST }) }));
    openTv("/tv?view=all");
    await screen.findByTestId("tv-all");
    const cell = usageCell();
    const groups = Array.from(cell.querySelectorAll("[data-active-group]")) as HTMLElement[];
    expect(groups.map((group) => group.dataset.activeGroup)).toEqual(["top", "least"]);
    expect(within(groups[0]).getByText("활동 상위 5명")).toBeInTheDocument();
    expect(within(groups[1]).getByText("활동 하위 5명")).toBeInTheDocument();
    const rows = (group: HTMLElement) => Array.from(group.querySelectorAll("[data-top-row]")).map((row) => row.textContent);
    expect(rows(groups[0])).toEqual(["강○일500", "남○이450", "도○삼400", "류○사350", "문○오300"]);
    expect(rows(groups[1])).toEqual(["박○육1", "서○칠2", "오○팔3", "장○구4", "최○십5"]);
    for (const row of Array.from(cell.querySelectorAll("[data-top-row]")) as HTMLElement[]) expect(row.style.flexWrap).toBe("nowrap");
    expect(smallFonts(cell, 28)).toEqual([]);
    expect(cell.textContent).not.toMatch(/@/);
  });

  it("names the empty least group when five or fewer people were active", async () => {
    serveTv(() => buildTv({ people_work: work({ top_active: TOP.slice(0, 3), least_active: [] }) }));
    openTv("/tv?view=all");
    await screen.findByTestId("tv-all");
    const least = usageCell().querySelector('[data-active-group="least"]') as HTMLElement;
    expect(least.querySelectorAll("[data-top-row]")).toHaveLength(0);
    expect(least).toHaveTextContent("활동한 사람이 더 없습니다");
  });

  it("parses board 4 and 7 as numbers up to 7", () => {
    expect(parseTvParams(new URLSearchParams("board=4&boards=3,4,7"))).toMatchObject({ fixed: 4, boards: [3, 4, 7], warnings: [] });
  });

  it("measures both groups against the largest activity of the two, so 220 is the longest bar and 150 is 150 / 220 long [f7-58 후속]", async () => {
    const top = [220, 210, 200, 190, 180].map((activity, i) => ({ name: TOP[i].name, activity }));
    const least = [3, 12, 40, 90, 150].map((activity, i) => ({ name: LEAST[i].name, activity }));
    serveTv(() => buildTv({ people_work: work({ top_active: top, least_active: least }) }));
    openTv("/tv?view=all");
    await screen.findByTestId("tv-all");
    const widths = (kind: string) =>
      Array.from(usageCell().querySelectorAll(`[data-active-group="${kind}"] [data-top-row] i`)).map((bar) => Number.parseFloat((bar as HTMLElement).style.width));
    const all = [...widths("top"), ...widths("least")];
    expect(Math.max(...all)).toBeCloseTo(100);
    expect(widths("top")[0]).toBeCloseTo(100);
    expect(widths("least")[4]).toBeCloseTo((150 / 220) * 100);
    expect(widths("least")[0]).toBeCloseTo((3 / 220) * 100);
    expect(widths("top")[4]).toBeCloseTo((180 / 220) * 100);
  });

  it.each([1, 2, 3, 4, 5, 6, 7])("keeps the board %i head title line inside the 48px head [TV 규칙 넘침 0]", async (n) => {
    serveTv(() => buildTv({ people_work: work() }));
    openTv(`/tv?board=${n}`);
    await screen.findByTestId("tv-board");
    const title = stage().querySelector("h2") as HTMLElement;
    const head = title.parentElement as HTMLElement;
    expect(head.style.height).toBe("48px");
    expect(Number.parseFloat(title.style.fontSize)).toBe(36);
    expect(Number(title.style.lineHeight)).toBeGreaterThan(0);
    expect(Number(title.style.lineHeight) * Number.parseFloat(title.style.fontSize)).toBeLessThanOrEqual(48);
  });
});
