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
import { TV_REFRESH_MS } from "../api/tv";
import { tv as tokens } from "../styles/tokens";
import { parseTvParams } from "./params";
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
    expect(await screen.findByRole("heading", { name: "이용자 현황" })).toBeInTheDocument();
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
  it("moves to the next board every 30 seconds and wraps 6 to 1 [A2-3]", async () => {
    serveTv();
    openTv();
    await screen.findByTestId("tv-board");
    const seen = [boardNumber()];
    for (let i = 0; i < 6; i += 1) {
      await advance(30_000);
      seen.push(boardNumber());
    }
    expect(seen).toEqual(["1", "2", "3", "4", "5", "6", "1"]);
  });

  it("does not move before 30 seconds", async () => {
    serveTv();
    openTv();
    await screen.findByTestId("tv-board");
    await advance(29_000);
    expect(boardNumber()).toBe("1");
  });

  it("pauses and resumes with the space key [A2-3]", async () => {
    serveTv();
    openTv();
    await screen.findByTestId("tv-board");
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
    openTv("/tv?boards=2,5&interval=45");
    await screen.findByTestId("tv-board");
    expect(boardNumber()).toBe("2");
    await advance(30_000);
    expect(boardNumber()).toBe("2");
    await advance(15_000);
    expect(boardNumber()).toBe("5");
    await advance(45_000);
    expect(boardNumber()).toBe("2");
  });

  it("moves by hand with the arrow keys", async () => {
    serveTv();
    openTv();
    await screen.findByTestId("tv-board");
    press("ArrowLeft");
    expect(boardNumber()).toBe("6");
    press("ArrowRight");
    press("ArrowRight");
    expect(boardNumber()).toBe("2");
  });
});

describe("refresh and stale band", () => {
  it("refetches every 60 seconds and not before [f7-30]", async () => {
    const requests = serveTv();
    openTv();
    await screen.findByTestId("tv-board");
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
    expect(screen.getByRole("heading", { name: "이용자 현황" })).toBeInTheDocument();

    server.use(http.get("*/api/usage/tv/", () => ok(buildTv())));
    await advance(60_000);
    await waitFor(() => expect(screen.queryByText(/데이터 멈춤/)).not.toBeInTheDocument());
  });

  it("shows the update time HH:mm without seconds in the header [f7-30]", async () => {
    serveTv();
    openTv();
    await screen.findByTestId("tv-board");
    expect(screen.getByRole("banner")).toHaveTextContent("갱신 10:00");
    expect(screen.getByRole("banner")).not.toHaveTextContent(/갱신 \d\d:\d\d:\d\d/);
  });
});

describe("combined view", () => {
  it("stays combined after 30 seconds and A toggles to rotation and back [A2-8]", async () => {
    serveTv();
    openTv("/tv?view=all");
    expect(await screen.findByTestId("tv-all")).toBeInTheDocument();
    await advance(31_000);
    expect(screen.getByTestId("tv-all")).toBeInTheDocument();
    for (const title of ["이용자 현황", "사용량 현황", "계정 정리", "미사용 현황", "변동 현황", "회수 목록"]) {
      expect(within(screen.getByTestId("tv-all")).getByRole("region", { name: title })).toBeInTheDocument();
    }
    press("a");
    expect(screen.queryByTestId("tv-all")).not.toBeInTheDocument();
    expect(boardNumber()).toBe("1");
    press("A");
    expect(screen.getByTestId("tv-all")).toBeInTheDocument();
  });

  it("switches with the header buttons", async () => {
    serveTv();
    openTv();
    await screen.findByTestId("tv-board");
    fireEvent.click(screen.getByRole("button", { name: "합본" }));
    expect(screen.getByTestId("tv-all")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "합본" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: "순환" }));
    expect(screen.getByTestId("tv-board")).toBeInTheDocument();
  });

  it("shows the same headline numbers as the boards [A2-8]", async () => {
    serveTv(() => buildTv({ money: syntheticMoney }));
    openTv("/tv?view=all");
    const all = await screen.findByTestId("tv-all");
    const accounts = within(all).getByRole("region", { name: "이용자 현황" });
    expect(accounts).toHaveTextContent("64%");
    const usage = within(all).getByRole("region", { name: "사용량 현황" });
    expect(usage).toHaveTextContent("140");
    const events = within(all).getByTestId("event-line");
    expect(events).toHaveTextContent("생성 1");
    const money = within(all).getByRole("region", { name: "돈" });
    expect(money).toHaveTextContent("12만원");
    const persons = within(all).getByRole("region", { name: "미사용 현황" });
    expect(persons).toHaveTextContent("10명최근 30일 사용");
    const reclaim = within(all).getByRole("region", { name: "회수 목록" });
    expect(reclaim).toHaveTextContent("4개 회수");
  });
});

describe("boards", () => {
  it("board 3 shows 1 · 1 · 1 in the flow for added, changed and removed [A2-6]", async () => {
    serveTv();
    openTv("/tv?board=3");
    const flow = await screen.findByTestId("event-line");
    expect(within(flow).getByText("생성 1")).toBeInTheDocument();
    expect(within(flow).getByText("수정 1")).toBeInTheDocument();
    expect(within(flow).getByText("삭제 1")).toBeInTheDocument();
  });

  it("board 4 becomes 계정 정리 with no currency when money is null [A2-7]", async () => {
    serveTv();
    openTv("/tv?board=4");
    expect(await screen.findByRole("heading", { name: "계정 정리" })).toBeInTheDocument();
    expect(stage().textContent).not.toMatch(CURRENCY);
    expect(stage()).toHaveTextContent("미사용 계정");
    expect(stage()).toHaveTextContent("해제한 계정 누적");
  });

  it("the combined view has no currency when money is null [A2-7]", async () => {
    serveTv();
    openTv("/tv?view=all");
    await screen.findByTestId("tv-all");
    expect(stage().textContent).not.toMatch(CURRENCY);
  });

  it("board 4 draws the money waterfall whose four steps add up to the end [A2-7]", async () => {
    serveTv(() => buildTv({ money: syntheticMoney }));
    openTv("/tv?board=4");
    expect(await screen.findByRole("heading", { name: "돈" })).toBeInTheDocument();
    const waterfall = screen.getByTestId("waterfall");
    const { seat_cost, leaking, saved, not_bought, waterfall_end } = syntheticMoney;
    expect(seat_cost! - leaking! + saved! + not_bought!).toBe(waterfall_end);
    expect(waterfall).toHaveTextContent("90만원");
    expect(waterfall).toHaveTextContent("−12만원");
    expect(waterfall).toHaveTextContent("+6만원");
    expect(waterfall).toHaveTextContent("+3만원");
    expect(waterfall).toHaveTextContent("87만원");
  });

  it.each([1, 2, 3, 4, 5, 6])("board %i has no font under 28px [A2-5]", async (n) => {
    serveTv(() => buildTv({ money: n === 4 ? syntheticMoney : null }));
    openTv(`/tv?board=${n}`);
    await screen.findByTestId("tv-board");
    expect(smallFonts(stage(), 28)).toEqual([]);
  });

  it("board 4 seat version has no font under 28px", async () => {
    serveTv();
    openTv("/tv?board=4");
    await screen.findByTestId("tv-board");
    expect(smallFonts(stage(), 28)).toEqual([]);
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
    await screen.findByTestId("tv-board");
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
    await screen.findByTestId("tv-board");
    const web = screen.getByRole("button", { name: "웹 화면" });
    expect(screen.getByRole("group", { name: "화면 방식" }).nextElementSibling).toBe(web);
    fireEvent.click(web);
    await waitFor(() => expect(router.state.location.pathname).not.toBe("/tv"));
    expect(screen.queryByTestId("tv-stage")).not.toBeInTheDocument();
  });

  it("goes to / with the W key", async () => {
    serveTv();
    const router = openTv();
    await screen.findByTestId("tv-board");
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
    expect(within(all).getByRole("region", { name: "미사용 현황" })).not.toHaveTextContent("03-16");
    expect(bigSentences(stage())).toEqual([]);
    expect(smallFonts(stage(), 22)).toEqual([]);
  });

  it("board 1 draws the single recorded month as one bar [f7-32]", async () => {
    serveTv(shortHistoryTv);
    openTv("/tv?board=1");
    await screen.findByTestId("tv-board");
    const bars = monthBars();
    expect(bars).toHaveLength(1);
    expect(bars[0]).toHaveTextContent("22");
    expect(bars[0]).toHaveTextContent("12월");
  });

  it.each([1, 3, 4, 6])("board %i keeps fonts at 28px or more with a short history", async (n) => {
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
    expect(note.parentElement).toHaveTextContent(/^2사용량 현황1인당 10건, 최근 30일$/);
    expect(Number.parseFloat(note.style.fontSize)).toBeGreaterThanOrEqual(22);
    expect(within(within(usage).getByTestId("usage-numbers")).queryByText(/1인당/)).toBeNull();
  });

  it("board 2 keeps 1인당 활동 as a big number", async () => {
    serveTv();
    openTv("/tv?board=2");
    await screen.findByTestId("tv-board");
    expect(stage()).toHaveTextContent("1인당 활동");
  });

  it("board 5 has no 맡은 프로젝트 column [A2-14]", async () => {
    serveTv();
    openTv("/tv?board=5");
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
  it("board 6 shows only a big dash, no since caption and no sparkline when reclaim_total is null [A2-13, f7-33]", async () => {
    serveTv(emptyReclaimTv);
    openTv("/tv?board=6");
    await screen.findByTestId("tv-board");
    for (const label of ["회수 대상", "회수", "회수율"]) {
      const tile = kpiTile(label);
      const big = tile.children[1] as HTMLElement;
      expect(big.textContent).toBe("-");
      expect(big.style.fontSize).toBe("88px");
      expect(tile).not.toHaveTextContent(SINCE_WORDS);
      expect(tile.querySelector("svg")).toBeNull();
    }
    expect(stage()).not.toHaveTextContent(SINCE_WORDS);
    expect(bigSentences(stage())).toEqual([]);
    expect(smallFonts(stage(), 28)).toEqual([]);
  });

  it("board 6 keeps the sparkline once reclaim has values and has no caption [f7-42]", async () => {
    serveTv();
    openTv("/tv?board=6");
    await screen.findByTestId("tv-board");
    expect(kpiTile("회수율").querySelector("svg")).not.toBeNull();
    expect(kpiTile("회수 대상").querySelector("[data-kpi-row]")).toBeNull();
  });

  it("the combined view shows only big dashes when reclaim_total is null [f7-33]", async () => {
    serveTv(emptyReclaimTv);
    openTv("/tv?view=all");
    const all = await screen.findByTestId("tv-all");
    const reclaim = within(all).getByRole("region", { name: "회수 목록" });
    const bigs = Array.from(reclaim.querySelectorAll("span")).filter((span) => sizeOf(span) === 54);
    expect(bigs.map((span) => span.textContent)).toEqual(["-", "-"]);
    expect(sinceLines(reclaim)).toEqual([]);
    expect(reclaim).not.toHaveTextContent(SINCE_WORDS);
    expect(bigSentences(stage())).toEqual([]);
    expect(smallFonts(stage(), 22)).toEqual([]);
  });

  it.each([
    [4, "새로 안 산 계정"],
  ])("board %i null cell %s shows a big dash and no caption [A2-13, f7-33, f7-42]", async (n, label) => {
    serveTv(emptyReclaimTv);
    openTv(`/tv?board=${n}`);
    await screen.findByTestId("tv-board");
    const tile = kpiTile(label);
    expect(tile.children[1].textContent).toBe("-");
    expect(tile.querySelector("[data-kpi-row]")).toBeNull();
  });

  it.each([1, 3, 4, 6])("board %i puts no sentence in a big number font with a short history [A2-13]", async (n) => {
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

  it("board 1 has no note beside 도구별 계정 구성 and puts a one-line change under each number [f7-37]", async () => {
    serveTv();
    openTv("/tv?board=1");
    await screen.findByTestId("tv-board");
    expect(within(stage()).getByText("도구별 계정 구성").children).toHaveLength(0);
    expect(stage()).not.toHaveTextContent(/직전 \d+일 대비|사용, 미사용/);
    const changes = Array.from(stage().querySelectorAll("[data-change]")) as HTMLElement[];
    expect(changes.map((change) => change.textContent)).toEqual(["▲ 1명", "▼ 2명", "▲ 1명", "▼ 2명"]);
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

  it("the combined change flow draws a zero step 4px high", async () => {
    serveTv(shortHistoryTv);
    openTv("/tv?view=all");
    const flow = within(await screen.findByTestId("tv-all")).getByTestId("event-line");
    for (const label of ["생성 0", "수정 0", "삭제 0"]) expect(within(flow).getByText(label)).toBeInTheDocument();
    const steps = Array.from(flow.querySelectorAll("[data-box]"));
    expect(steps.map((rect) => rect.getAttribute("height"))).toEqual(["4", "4", "4"]);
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
    await screen.findByTestId("tv-board");
    expect(stage().style.transform).toBe(transform);
  });

  it("puts the stage under the tv token surface", async () => {
    serveTv();
    openTv("/tv");
    await screen.findByTestId("tv-board");
    expect(stage().closest('[data-surface="tv"]')).not.toBeNull();
  });

  it("fills the width with ?fit=fill [A2-1]", async () => {
    serveTv();
    openTv("/tv?fit=fill", { size: [2560, 1080] });
    await screen.findByTestId("tv-board");
    expect(stage().style.transform).toBe(`scale(${2560 / 1920})`);
  });

  it("draws without animation when reduced motion is set", async () => {
    serveTv();
    openTv("/tv", { reducedMotion: true });
    await screen.findByTestId("tv-board");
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
    await screen.findByTestId("tv-board");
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
    await screen.findByTestId("tv-board");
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

  it("board 2 tags only the card whose days differ from the header and none at 0 days [f7-32, f7-33, f7-42]", async () => {
    serveTv(shortPrevTv);
    openTv("/tv?board=2");
    await screen.findByTestId("tv-board");
    expect(kpiTile("Jira 티켓")).toHaveTextContent("▲ 8 (직전 5일)");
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

  it("the combined view tags only the item delta whose days differ from the header [f7-42]", async () => {
    serveTv(shortPrevTv);
    openTv("/tv?view=all");
    const all = await screen.findByTestId("tv-all");
    expect(all).toHaveTextContent("▲ 8 (직전 5일)");
    expect(all).not.toHaveTextContent("▲ 6 (직전");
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
    await screen.findByTestId("tv-board");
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
    await screen.findByTestId("tv-board");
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
    await screen.findByTestId("tv-board");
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
    await screen.findByTestId(path.includes("all") ? "tv-all" : "tv-board");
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
    await screen.findByTestId("tv-board");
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
    await screen.findByTestId("tv-board");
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
    await screen.findByTestId("tv-board");
    const url = new URL(requests[0].url);
    expect(url.searchParams.get("from")).toBe(RANGE_FROM);
    expect(url.searchParams.get("to")).toBe("2026-12-17");
    const title = within(screen.getByRole("banner")).getByRole("heading", { level: 1 });
    expect(title.querySelector("small")?.textContent).toBe("11-26 ~ 12-17  직전 22일과 비교");
    expect(title).not.toHaveTextContent("최근 30일");
  });

  it("asks without a period and says 최근 30일 by default", async () => {
    const requests = serveTv();
    openTv();
    await screen.findByTestId("tv-board");
    const url = new URL(requests[0].url);
    expect(url.search).toBe("");
    const title = within(screen.getByRole("banner")).getByRole("heading", { level: 1 });
    expect(title.querySelector("small")?.textContent).toBe("최근 30일  직전 30일과 비교");
  });

  it.each([
    [2, ["최근 22일"]],
    [3, ["최근 22일"]],
    [6, []],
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
    const people = within(all).getByRole("region", { name: "미사용 현황" });
    expect(textOf(all).replace(textOf(people), "")).not.toMatch(/(최근|직전) 30일/);
  });

  it("board 5 counts from today whatever the period [f4-33]", async () => {
    serveTv(rangedTv);
    openTv(`${RANGED}&board=5`);
    const board = await screen.findByRole("region", { name: "미사용 현황" });
    expect(within(board).getByTestId("people-big")).toHaveTextContent("최근 30일 사용");
    expect(board).not.toHaveTextContent(/22일/);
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
    await screen.findByTestId("tv-board");
    const seen: string[] = [];
    const stop = router.subscribe((state) => seen.push(`${state.location.pathname}${state.location.search}`));
    press("w");
    await waitFor(() => expect(seen[0]).toBe(`/${search}`));
    stop();
  });

  it("the 웹 화면 button takes the same address as W", async () => {
    serveTv(rangedTv);
    const router = openTv(RANGED);
    await screen.findByTestId("tv-board");
    const seen: string[] = [];
    const stop = router.subscribe((state) => seen.push(`${state.location.pathname}${state.location.search}`));
    fireEvent.click(screen.getByRole("button", { name: "웹 화면" }));
    await waitFor(() => expect(seen[0]).toBe(`/?from=${RANGE_FROM}&to=2026-12-17`));
    stop();
  });

  it("treats an empty from and to as no period", async () => {
    serveTv();
    const router = openTv("/tv?from=&to=");
    await screen.findByTestId("tv-board");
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
    await screen.findByTestId("tv-board");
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
    await screen.findByTestId("tv-board");
    expect(screen.getByRole("button", { name: "순환 멈춤" })).toBeInTheDocument();
    expect(screen.queryByTestId("tv-paused")).toBeNull();
  });

  it("does not show 멈춤 on a fixed board", async () => {
    serveTv();
    openTv("/tv?board=3");
    await screen.findByTestId("tv-board");
    press(" ");
    expect(screen.queryByTestId("tv-paused")).toBeNull();
  });

  it("ignores a held space key", async () => {
    serveTv();
    openTv();
    await screen.findByTestId("tv-board");
    press(" ");
    fireEvent.keyDown(window, { key: " ", repeat: true });
    expect(screen.getByRole("button", { name: "순환 재생" })).toBeInTheDocument();
  });
});

describe("v0.0.5.1 board names [f7-29]", () => {
  it("names board 1 이용자 현황 and board 5 미사용 현황 in rotation and in the combined view", async () => {
    serveTv();
    openTv("/tv?board=1");
    expect(await screen.findByRole("heading", { name: "이용자 현황" })).toBeInTheDocument();
    cleanup();
    serveTv();
    openTv("/tv?board=5");
    expect(await screen.findByRole("heading", { name: "미사용 현황" })).toBeInTheDocument();
    cleanup();
    serveTv();
    openTv("/tv?view=all");
    const all = await screen.findByTestId("tv-all");
    expect(within(all).getByRole("region", { name: "이용자 현황" })).toBeInTheDocument();
    expect(within(all).getByRole("region", { name: "미사용 현황" })).toBeInTheDocument();
    expect(stage()).not.toHaveTextContent(/계정 현황|개인별 현황/);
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

  it("puts 개인별 4, 변동 5, 회수 3 under 계정 4, 사용량 5, 돈 3 in two equal rows", async () => {
    serveTv();
    openTv("/tv?view=all");
    const all = await screen.findByTestId("tv-all");
    expect(all.style.gridTemplateRows).toBe("1fr 1fr");
    const cells = Array.from(all.children) as HTMLElement[];
    expect(cells.map((cell) => cell.getAttribute("aria-label"))).toEqual(["이용자 현황", "사용량 현황", "계정 정리", "미사용 현황", "변동 현황", "회수 목록"]);
    expect(cells.map((cell) => cell.style.gridColumn)).toEqual(["span 4", "span 5", "span 3", "span 4", "span 5", "span 3"]);
  });

  it("stacks the two reclaim numbers", async () => {
    serveTv();
    openTv("/tv?view=all");
    const reclaim = within(await screen.findByTestId("tv-all")).getByRole("region", { name: "회수 목록" });
    const stack = within(reclaim).getByTestId("reclaim-numbers");
    expect(stack.style.flexDirection).toBe("column");
    expect(stack.children).toHaveLength(2);
  });
});

describe("v0.0.5 1차 event line [f7-24]", () => {
  it("board 3 draws 생성, 수정, 삭제 left to right with arrows between, no 지금 계정 box and no ribbons [f7-24, f7-36]", async () => {
    const base = buildTv();
    serveTv(() => ({
      ...base,
      events: {
        ...base.events,
        totals: { added: 4, changed: 2, removed: 1 },
        by_tool: { jira: { added: 3, changed: 0, removed: 1 }, smartsheet: { added: 1, changed: 2, removed: 0 } },
      },
    }));
    openTv("/tv?board=3");
    const line = await screen.findByTestId("event-line");
    const boxes = Array.from(line.querySelectorAll("[data-box]"));
    expect(boxes.map((box) => box.getAttribute("data-box"))).toEqual(["added", "changed", "removed"]);
    const xs = boxes.map((box) => Number(box.getAttribute("x")));
    expect([...xs].sort((a, b) => a - b)).toEqual(xs);
    expect(line.querySelectorAll("[data-arrow]")).toHaveLength(2);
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
    ["/tv?board=3", null],
    ["/tv?board=4", null],
    ["/tv?board=4", syntheticMoney],
    ["/tv?board=5", null],
    ["/tv?board=6", null],
    ["/tv?view=all", null],
    ["/tv?view=all", syntheticMoney],
  ] as const)("%s has no 좌석 (money %o)", async (path, money) => {
    serveTv(() => buildTv({ money }));
    openTv(path);
    await screen.findByTestId(path.includes("all") ? "tv-all" : "tv-board");
    expect(textOf(document.body)).not.toContain("좌석");
  });

  it("explains the unit price as the cost of one account for a month", async () => {
    serveTv(() => buildTv({ money: syntheticMoney }));
    openTv("/tv?board=4");
    await screen.findByTestId("tv-board");
    expect(stage()).toHaveTextContent("계정 1개를 한 달 쓴 비용");
    expect(stage()).toHaveTextContent("계정 비용");
  });

  it("shows the masked names from the response as they are", async () => {
    serveTv();
    openTv("/tv?board=3");
    await screen.findByTestId("tv-board");
    expect(stage()).toHaveTextContent("가○수");
    expect(stage()).toHaveTextContent("BO***b");
  });
});

describe("v0.0.5 2차 login line [f7-27, f5-2차-6]", () => {
  const line = () => screen.getByTestId("tv-login");

  it("shows only today's failures on the rotation footer, no name and no time [f7-37]", async () => {
    serveTv();
    openTv();
    await screen.findByTestId("tv-board");
    expect(line()).toHaveTextContent(/^오늘 로그인 실패 2건$/);
    expect(line()).not.toHaveTextContent("김○수");
    expect(line()).not.toHaveTextContent("최근 로그인");
    expect(screen.getByRole("contentinfo")).toContainElement(line());
  });

  it("drops the failure words at 0 and paints them red from 3", async () => {
    serveTv(() => buildTv({ login: { last: { at: Date.UTC(2026, 11, 17, 4, 5), name: "김○수", role: "operator" }, fail_today: 0 } }));
    openTv();
    await screen.findByTestId("tv-board");
    expect(line()).toBeEmptyDOMElement();
    cleanup();
    serveTv(() => buildTv({ login: { last: { at: Date.UTC(2026, 11, 17, 4, 5), name: "김○수", role: "admin" }, fail_today: 3 } }));
    openTv();
    await screen.findByTestId("tv-board");
    expect(cssColor(within(line()).getByText("오늘 로그인 실패 3건").style.color)).toBe(cssColor(C.badInk));
  });

  it("shows the failures even when nobody logged in [f7-37]", async () => {
    serveTv(() => buildTv({ login: { last: null, fail_today: 4 } }));
    openTv();
    await screen.findByTestId("tv-board");
    expect(line()).toHaveTextContent(/^오늘 로그인 실패 4건$/);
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
    await screen.findByTestId("tv-board");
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
    await screen.findByTestId(path.includes("all") ? "tv-all" : "tv-board");
    const rounds = path.includes("all") ? 1 : 6;
    for (let board = 0; board < rounds; board += 1) {
      expect(stage()).not.toHaveTextContent(/계정 현황|개인별 현황/);
      expect(document.querySelector('[aria-label="계정 현황"], [aria-label="개인별 현황"]')).toBeNull();
      press("ArrowRight");
    }
  });
});

describe("v0.0.5.4 change reasons and bought seats [f7-26, f7-28]", () => {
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
    openTv("/tv?board=3");
    const line = await screen.findByTestId("event-line");
    const reasons = within(line).getByTestId("change-reasons");
    const rows = Array.from(reasons.querySelectorAll("[data-reason]"));
    expect(rows.map((row) => row.textContent)).toEqual(["비활성화 5", "다시 활성 1", "종류 변경 2", "권한 3"]);
    expect(reasons.textContent).not.toMatch(/배정 해제|초대 거절|기타/);
    const changedBox = line.querySelector('[data-box="changed"]');
    rows.forEach((row) => {
      expect(Number(row.getAttribute("x"))).toBe(Number(changedBox?.getAttribute("x")));
      expect(Number(row.getAttribute("font-size"))).toBeGreaterThanOrEqual(28);
    });
  });

  it("has no reason line when every reason is zero", async () => {
    const base = buildTv();
    serveTv(() => ({ ...base, events: { ...base.events, changed_by_reason: noReasons } }));
    openTv("/tv?board=3");
    const line = await screen.findByTestId("event-line");
    expect(within(line).queryByTestId("change-reasons")).not.toBeInTheDocument();
  });

  it("reads a recent line as day, name, 수정, reason", async () => {
    serveTv(withReasons);
    openTv("/tv?board=3");
    const board = await screen.findByRole("region", { name: "변동 현황" });
    const row = within(board).getAllByRole("row")[0];
    expect(row.textContent).toMatch(/김○수수정비활성화$/);
  });

  it("the combined view also shows the reason numbers", async () => {
    serveTv(withReasons);
    openTv("/tv?view=all");
    const all = await screen.findByTestId("tv-all");
    expect(within(all).getByTestId("change-reasons")).toHaveTextContent("비활성화 5");
  });

  it("shows bought seats on board 4 only when the server gives them", async () => {
    const base = buildTv();
    serveTv(() => ({ ...base, seats: { ...base.seats, jira: { ...base.seats.jira!, bought: 300, remaining: 40 } } }));
    openTv("/tv?board=4");
    expect(await screen.findByTestId("seats-bought")).toHaveTextContent("Jira 산 계정 300, 남은 계정 40");
  });

  it("has no bought seats line without the numbers", async () => {
    serveTv();
    openTv("/tv?board=4");
    await screen.findByRole("heading", { name: "계정 정리" });
    expect(screen.queryByTestId("seats-bought")).not.toBeInTheDocument();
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

  it("board 1 draws only the two months that have values and their sums, with no notice [f7-32, f7-33]", async () => {
    serveTv(twoMonthsTv);
    openTv("/tv?board=1");
    await screen.findByTestId("tv-board");
    const bars = monthBars();
    expect(bars.map((bar) => bar.querySelector("b")?.textContent)).toEqual(["26", "30"]);
    expect(bars.map((bar) => bar.lastElementChild?.textContent)).toEqual(["10월", "12월"]);
    expect(stage()).not.toHaveTextContent(SINCE_WORDS);
  });

  it("board 1 shows a dash when no month has a value [f7-33]", async () => {
    const base = buildTv();
    const none = (source: NonNullable<typeof base.tools.jira>) => ({ ...source, seat_months: source.seat_months.map((m) => ({ month: m.month, value: null })) });
    serveTv(() => ({ ...base, tools: { jira: none(base.tools.jira!), smartsheet: none(base.tools.smartsheet!) } }));
    openTv("/tv?board=1");
    await screen.findByTestId("tv-board");
    expect(monthBars()).toEqual([]);
    const card = within(stage()).getByText("월별 계정 수").parentElement as HTMLElement;
    expect(card.lastElementChild).toHaveTextContent(/^-$/);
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

  it("board 3 starts the daily strip on the first day changes can be seen [f7-32]", async () => {
    const base = buildTv();
    serveTv(() => ({ ...base, since: { ...base.since, events: { from: "2026-12-09", since: "2026-12-10" } } }));
    openTv("/tv?board=3");
    const board = await screen.findByRole("region", { name: "변동 현황" });
    expect(board).toHaveTextContent(/날짜별 변동.*12\/10.*12\/17$/);
    expect(board).not.toHaveTextContent("11/18");
  });

  it("board 4 replaces the waterfall and the monthly account count with 월별 미사용 계정 [f7-36, f7-37]", async () => {
    serveTv(twoMonthsTv);
    openTv("/tv?board=4");
    await screen.findByRole("heading", { name: "계정 정리" });
    expect(screen.queryByTestId("waterfall")).not.toBeInTheDocument();
    expect(within(stage()).getByText("월별 미사용 계정")).toBeInTheDocument();
    expect(stage()).not.toHaveTextContent("월별 계정 수");
    expect(stage()).not.toHaveTextContent("계정은 어디로 가나");
    expect(monthBars().map((bar) => bar.querySelector("b")?.textContent)).toEqual(["6", "10"]);
    expect(kpiTile("미사용 계정")).toHaveTextContent("8개");
    expect(kpiTile("지금 계정")).toHaveTextContent("22개");
  });

  it.each([2, 3, 4, 5, 6])("board %i has no monthly account count [f7-36]", async (n) => {
    serveTv();
    openTv(`/tv?board=${n}`);
    await screen.findByTestId("tv-board");
    expect(stage()).not.toHaveTextContent("월별 계정 수");
  });

  it("the combined 이용자 현황 cell drops the 미사용 계정 line [f7-36]", async () => {
    serveTv();
    openTv("/tv?view=all");
    const accounts = within(await screen.findByTestId("tv-all")).getByRole("region", { name: "이용자 현황" });
    expect(accounts).not.toHaveTextContent("미사용 계정");
  });

  it("the combined flow has only 생성, 수정, 삭제 [f7-36]", async () => {
    serveTv();
    openTv("/tv?view=all");
    const flow = within(await screen.findByTestId("tv-all")).getByTestId("event-line");
    expect(Array.from(flow.querySelectorAll("[data-box]")).map((box) => box.getAttribute("data-box"))).toEqual(["added", "changed", "removed"]);
    expect(flow).not.toHaveTextContent("지금 계정");
  });

  it("board 6 has three number cards in 개 and %, keeps 남은 대상 in the flow bar only and drops the definition line [f7-36, f7-37, f7-39]", async () => {
    serveTv();
    openTv("/tv?board=6");
    const board = await screen.findByRole("region", { name: "회수 목록" });
    const tiles = Array.from(board.children[1].children) as HTMLElement[];
    expect(tiles.map((tile) => tile.firstElementChild?.textContent)).toEqual(["회수 대상", "회수", "회수율"]);
    expect(tiles.map((tile) => tile.children[1].querySelector("small")?.textContent)).toEqual(["개", "개", "%"]);
    expect(within(board).getByTestId("reclaim-split")).toHaveTextContent("남은 대상 6");
    expect(kpiTile("회수 대상")).toHaveTextContent("10개");
    expect(board).not.toHaveTextContent(/\d\s*명/);
    expect(board).not.toHaveTextContent("회수 = ");
    expect(board).toHaveTextContent("최근 4개 가운데 1개");
  });

  it("the combined reclaim cell counts accounts in 개 [f7-39]", async () => {
    serveTv();
    openTv("/tv?view=all");
    const reclaim = within(await screen.findByTestId("tv-all")).getByRole("region", { name: "회수 목록" });
    expect(reclaim).toHaveTextContent("4개 회수");
    expect(reclaim).toHaveTextContent("회수 대상 10개");
    expect(reclaim).not.toHaveTextContent(/\d\s*명/);
  });

  it("board 4 money view draws only the cost months that have values [f7-32]", async () => {
    const money = { ...syntheticMoney, months: syntheticMoney.months.map((m, i) => ({ month: m.month, value: i < 4 ? null : m.value })) };
    serveTv(() => buildTv({ money }));
    openTv("/tv?board=4");
    await screen.findByRole("heading", { name: "돈" });
    expect(monthBars()).toHaveLength(2);
  });

  it("uses the v3 sizes: board title 36, card title 32, big number 88, ring number 44, combined big 54 [f7-40]", async () => {
    serveTv();
    openTv("/tv");
    await screen.findByTestId("tv-board");
    expect(screen.getByRole("heading", { level: 2, name: "이용자 현황" }).style.fontSize).toBe("36px");
    expect(within(stage()).getByText("두 도구 사용률").style.fontSize).toBe("32px");
    const rings = Array.from(stage().querySelectorAll("[data-ring] text")).map((text) => text.getAttribute("font-size"));
    expect(rings).toEqual(["88", "44", "44"]);
    press("ArrowRight");
    expect((kpiTile("활동 건수").children[1] as HTMLElement).style.fontSize).toBe("88px");
    expect(kpiTile("활동 건수").style.height).toBe("190px");
    press("a");
    const reclaim = within(screen.getByTestId("tv-all")).getByRole("region", { name: "회수 목록" });
    expect(Array.from(reclaim.querySelectorAll("span")).filter((span) => sizeOf(span) === 54)).toHaveLength(2);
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

  it("board 1 stacks Jira under Smartsheet each month with the sum on top [f7-31]", async () => {
    serveTv();
    openTv("/tv?board=1");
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
    openTv("/tv?board=1");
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
    openTv("/tv?board=1");
    await screen.findByTestId("tv-board");
    for (const bar of monthBars()) {
      const pieces = segments(bar);
      expect(pieces.map((piece) => piece.getAttribute("data-seg"))).toEqual(["jira"]);
      expect(pieces[0].style.borderRadius).toBe("4px 4px 0 0");
    }
    cleanup();
    serveTv(() => ({ ...base, tools: { jira: base.tools.jira, smartsheet: null }, total: null, seats: { ...base.seats, smartsheet: null, total: null } }));
    openTv("/tv?board=1");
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

  it("board 1 has no separate legend on the monthly card [f7-31]", async () => {
    serveTv();
    openTv("/tv?board=1");
    await screen.findByTestId("tv-board");
    const card = within(stage()).getByText("월별 계정 수").closest("div")?.parentElement as HTMLElement;
    expect(card).not.toHaveTextContent(/Jira|Smartsheet/);
  });

  it("board 4 stacks 월별 미사용 계정 and puts a Jira, Smartsheet legend in the card head [f7-36]", async () => {
    serveTv();
    openTv("/tv?board=4");
    await screen.findByRole("heading", { name: "계정 정리" });
    const title = within(stage()).getByText("월별 미사용 계정");
    const legend = within(title).getByTestId("month-legend");
    expect(legend).toHaveTextContent(/^Jira\s*Smartsheet$/);
    expect(legend.style.fontSize).toBe("28px");
    expect(cssColor(legend.style.color)).toBe(cssColor(C.ink3));
    const bars = monthBars();
    expect(bars.map((bar) => bar.querySelector("b")?.textContent)).toEqual(Array(5).fill("6"));
    expect(segments(bars[0]).map((piece) => piece.getAttribute("data-seg"))).toEqual(["smartsheet", "jira"]);
  });

  it("the combined 계정 정리 cell stacks the monthly account count the same way without a legend [f7-31]", async () => {
    serveTv();
    openTv("/tv?view=all");
    const cell = within(await screen.findByTestId("tv-all")).getByRole("region", { name: "계정 정리" });
    const bars = monthBars(cell);
    expect(bars).toHaveLength(5);
    expect(segments(bars[0]).map((piece) => piece.getAttribute("data-seg"))).toEqual(["smartsheet", "jira"]);
    expect((bars[0].parentElement as HTMLElement).style.paddingBottom).toBe("32px");
    expect(within(cell).queryByTestId("month-legend")).toBeNull();
  });
});

describe("v0.0.6.3 people by period, combined 미사용 현황, change reasons [f7-34, f7-35, f7-36, f7-38]", () => {
  const ROW_NAMES = ["최근 7일 안 사용", "최근 30일 안 사용", "최근 90일 안 사용", "90일 넘게 안 씀", "기록 없음"];
  const peopleRows = (root: Element) => Array.from(root.querySelectorAll("[data-people-row]")) as HTMLElement[];
  const barOf = (row: HTMLElement) => row.querySelector("[data-people-bar]") as HTMLElement;
  const trackOf = (row: HTMLElement) => barOf(row).parentElement as HTMLElement;
  const widthOf = (row: HTMLElement) => Number.parseFloat(barOf(row).style.width);
  const nameOf = (row: HTMLElement) => row.querySelector("[data-people-name]") as HTMLElement;
  const countOf = (row: HTMLElement) => row.querySelector("b") as HTMLElement;

  it("board 5 draws five bars from the people field with growing top three and the 30 day number on top [f7-34]", async () => {
    serveTv();
    openTv("/tv?board=5");
    const board = await screen.findByRole("region", { name: "미사용 현황" });
    const rows = peopleRows(board);
    expect(rows.map((row) => nameOf(row).textContent)).toEqual(ROW_NAMES);
    expect(rows.map((row) => countOf(row).textContent)).toEqual(["6명", "10명", "12명", "2명", "1명"]);
    rows.forEach((row, i) => expect(widthOf(row)).toBeCloseTo(([6, 10, 12, 2, 1][i] / 15) * 100, 5));
    expect(widthOf(rows[0])).toBeLessThan(widthOf(rows[1]));
    expect(widthOf(rows[1])).toBeLessThan(widthOf(rows[2]));
    expect(rows.map((row) => barOf(row).style.background)).toEqual([C.ok, C.ok, C.ok, C.bad, C.other].map(cssColor));
    expect(cssColor(C.other)).not.toBe(cssColor(C.track));
    rows.forEach((row) => expect(trackOf(row).style.background).toBe(cssColor(C.track)));
    const top = within(board).getByTestId("people-big");
    expect(top).toHaveTextContent("최근 30일 사용");
    expect(top).toHaveTextContent("10명");
    expect(top).toHaveTextContent("전체 15명");
    expect(board).toHaveTextContent("기간별 사용 인원");
  });

  it("board 5 bars are at least 28px thick with a fixed name width and 16px between rows [f7-34]", async () => {
    serveTv();
    openTv("/tv?board=5");
    const board = await screen.findByRole("region", { name: "미사용 현황" });
    const rows = peopleRows(board);
    rows.forEach((row) => expect(Number.parseFloat(trackOf(row).style.height)).toBeGreaterThanOrEqual(28));
    expect(new Set(rows.map((row) => row.style.gridTemplateColumns)).size).toBe(1);
    expect(rows[0].style.gridTemplateColumns).toMatch(/^\d+px /);
    expect((rows[0].parentElement as HTMLElement).style.gap).toBe("16px");
    expect(smallFonts(stage(), 28)).toEqual([]);
  });

  it("board 5 drops the used, unused and 90+ numbers, the ring and the idle bins but keeps the person table [f7-34]", async () => {
    serveTv();
    openTv("/tv?board=5");
    const board = await screen.findByRole("region", { name: "미사용 현황" });
    expect(board.querySelectorAll("[data-ring]")).toHaveLength(0);
    expect(board).not.toHaveTextContent(/검토 대상|사용 비율|1~30|31~60|61~90/);
    expect(within(board).queryByText("사용", { selector: "div" })).toBeNull();
    expect(within(board).queryByText("미사용", { selector: "div" })).toBeNull();
    expect(within(board).getByText("사람별 사용 상태")).toBeInTheDocument();
    expect(within(board).getByRole("table")).toHaveTextContent("다○수");
  });

  it.each([
    ["missing", undefined],
    ["null", null],
  ])("board 5 and the combined cell show - when people is %s [f7-34]", async (_, people) => {
    serveTv(() => ({ ...buildTv(), people: people as never }));
    openTv("/tv?board=5");
    const board = await screen.findByRole("region", { name: "미사용 현황" });
    expect(within(board).getByTestId("people-big")).toHaveTextContent(/^최근 30일 사용-전체 -$/);
    expect(peopleRows(board).map((row) => countOf(row).textContent)).toEqual(Array(5).fill("-"));
    expect(peopleRows(board).map(widthOf)).toEqual(Array(5).fill(0));
    press("a");
    const cell = within(screen.getByTestId("tv-all")).getByRole("region", { name: "미사용 현황" });
    expect(peopleRows(cell).map((row) => countOf(row).textContent)).toEqual(Array(5).fill("-"));
  });

  it("board 5 shows - for a single null value and keeps the others", async () => {
    const base = buildTv();
    serveTv(() => ({ ...base, people: { ...base.people!, active_within: { ...base.people!.active_within, "7": null } } }));
    openTv("/tv?board=5");
    const board = await screen.findByRole("region", { name: "미사용 현황" });
    expect(peopleRows(board).map((row) => countOf(row).textContent)).toEqual(["-", "10명", "12명", "2명", "1명"]);
  });

  it("the combined 미사용 현황 cell repeats board 5 numbers small, without a note or person names [f7-35]", async () => {
    serveTv();
    openTv("/tv?view=all");
    const cell = within(await screen.findByTestId("tv-all")).getByRole("region", { name: "미사용 현황" });
    const rows = peopleRows(cell);
    expect(rows.map((row) => nameOf(row).textContent)).toEqual(ROW_NAMES);
    expect(rows.map((row) => countOf(row).textContent)).toEqual(["6명", "10명", "12명", "2명", "1명"]);
    expect(rows.map((row) => barOf(row).style.background)).toEqual([C.ok, C.ok, C.ok, C.bad, C.other].map(cssColor));
    rows.forEach((row) => {
      expect(trackOf(row).style.height).toBe("20px");
      expect(row.style.fontSize).toBe("22px");
    });
    expect((rows[0].parentElement as HTMLElement).style.gap).toBe("10px");
    const big = within(cell).getByTestId("people-big");
    expect(big).toHaveTextContent("최근 30일 사용");
    expect(within(big).getByText("10").style.fontSize).toBe("54px");
    expect(within(big).getByText("전체 15명").style.fontSize).toBe("22px");
    expect(cell.firstElementChild?.textContent).toBe("5미사용 현황");
    expect(cell).not.toHaveTextContent(/다○수|CH\*\*\*s|1~30|31~60|검토 대상/);
    expect(smallFonts(cell, 22)).toEqual([]);
  });

  it("the combined reclaim cell drops 남은 대상 and keeps 회수, 회수율, 신규 and a small 회수 대상 line [f7-36]", async () => {
    serveTv();
    openTv("/tv?view=all");
    const reclaim = within(await screen.findByTestId("tv-all")).getByRole("region", { name: "회수 목록" });
    expect(reclaim).not.toHaveTextContent("남은 대상");
    expect(reclaim).toHaveTextContent("4개 회수");
    expect(reclaim).toHaveTextContent("회수율 40%");
    expect(reclaim).toHaveTextContent("2개신규");
    expect(within(reclaim).getByText("회수 대상 10개").style.fontSize).toBe("22px");
  });

  const withReasons = () => {
    const base = buildTv();
    return { ...base, events: { ...base.events, totals: { added: 1, changed: 5, removed: 1 }, changed_by_reason: { ...noReasons, inactive: 2, reactivated: 1, permission: 2 } } };
  };

  it("board 3 puts one line per reason under the 수정 box, name faint and normal, number bold ink, no warn color [f7-38]", async () => {
    serveTv(withReasons);
    openTv("/tv?board=3");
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
      expect(row.getAttribute("font-size")).toBe("28");
      const [name, count] = Array.from(row.querySelectorAll("tspan"));
      expect(name.getAttribute("fill")).toBe(C.ink3);
      expect(name.getAttribute("font-weight")).toBe("400");
      expect(count.getAttribute("fill")).toBe(C.ink);
      expect(count.getAttribute("font-weight")).toBe("700");
    });
    expect(within(line).getByTestId("change-reasons").innerHTML).not.toMatch(new RegExp(`${C.warnInk}|${C.warn}`, "i"));
  });

  it("the combined change cell draws the reasons the same way at 22px [f7-38]", async () => {
    serveTv(withReasons);
    openTv("/tv?view=all");
    const line = within(await screen.findByTestId("tv-all")).getByTestId("event-line");
    const rows = Array.from(line.querySelectorAll("[data-reason]"));
    expect(rows.map((row) => row.textContent)).toEqual(["비활성화 2", "다시 활성 1", "권한 2"]);
    rows.forEach((row) => {
      expect(row.getAttribute("font-size")).toBe("22");
      const [name, count] = Array.from(row.querySelectorAll("tspan"));
      expect(name.getAttribute("fill")).toBe(C.ink3);
      expect(count.getAttribute("font-weight")).toBe("700");
    });
    expect(within(line).getByTestId("change-reasons").innerHTML).not.toMatch(new RegExp(`${C.warnInk}|${C.warn}`, "i"));
  });
});

describe("v0.0.6.4 v3 structure and words [f7-42]", () => {
  const BOARD_TITLES = ["이용자 현황", "사용량 현황", "변동 현황", "계정 정리", "미사용 현황", "회수 목록"];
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

  it("the money view head drops the description and keeps the unit price chip [drop_subtitles]", async () => {
    serveTv(() => buildTv({ money: syntheticMoney }));
    openTv("/tv?board=4");
    const board = await screen.findByRole("region", { name: "돈" });
    expect(board.firstElementChild).not.toHaveTextContent("새는 돈, 아낀 돈, 새로 안 산 돈");
    expect(board.firstElementChild).toHaveTextContent("단가 = 계정 1개를 한 달 쓴 비용");
  });

  it.each(["/tv?board=1", "/tv?board=2", "/tv?board=3", "/tv?board=4", "/tv?board=5", "/tv?board=6", "/tv?view=all"])(
    "%s has none of the dropped notes [DROP_NOTES]",
    async (path) => {
      serveTv();
      openTv(path);
      await shown();
      DROPPED_NOTES.forEach((note) => expect(stage()).not.toHaveTextContent(note));
    },
  );

  it("board 4 and board 6 number cards have no line under the number [DROP_NOTES]", async () => {
    serveTv();
    openTv("/tv?board=4");
    await screen.findByRole("region", { name: "계정 정리" });
    ["미사용 계정", "해제한 계정 누적", "새로 안 산 계정", "지금 계정"].forEach((label) => expect(kpiTile(label).querySelector("[data-kpi-row]")).toBeNull());
    cleanup();
    serveTv();
    openTv("/tv?board=6");
    await screen.findByRole("region", { name: "회수 목록" });
    ["회수 대상", "회수"].forEach((label) => expect(kpiTile(label).querySelector("[data-kpi-row]")).toBeNull());
    expect(kpiTile("회수율").querySelector("[data-kpi-row]")).not.toHaveTextContent(/\S/);
  });

  it.each(["/tv?board=2", "/tv?board=3", "/tv?view=all"])("%s with full history keeps the previous days in the header only [drop_prev_tag]", async (path) => {
    serveTv();
    openTv(path);
    await shown();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("직전 30일과 비교");
    const main = stage().querySelector("main") as HTMLElement;
    expect(main).toHaveTextContent(/▲ \d/);
    expect(main).not.toHaveTextContent(/\(직전 \d+일\)/);
  });

  it.each(["/tv?board=2", "/tv?board=3", "/tv?view=all"])("%s with the same short days everywhere tags no card [drop_prev_tag]", async (path) => {
    serveTv(() => {
      const tv = buildTv();
      return { ...tv, period: { ...tv.period, days: 5 }, prev: { ...tv.prev, covered: { jira: 5, smartsheet: 5 } } };
    });
    openTv(path);
    await shown();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("직전 5일과 비교");
    expect(stage().querySelector("main")).not.toHaveTextContent(/\(직전 \d+일\)/);
  });

  it("a card whose comparison days differ from the header gets (직전 n일) on board 2, board 3 and the combined view [f7-42 ⓑ]", async () => {
    const mixed = () => {
      const tv = buildTv();
      return { ...tv, prev: { ...tv.prev, covered: { jira: 5, smartsheet: 30 } } };
    };
    serveTv(mixed);
    openTv("/tv?board=2");
    await screen.findByRole("region", { name: "사용량 현황" });
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("직전 5일과 비교");
    expect(kpiTile("Smartsheet 행")).toHaveTextContent("▲ 6 (직전 30일)");
    expect(kpiTile("Jira 티켓")).not.toHaveTextContent("(직전");
    expect(kpiTile("활동 건수")).not.toHaveTextContent("(직전");
    expect(kpiTile("1인당 활동")).not.toHaveTextContent("(직전");
    cleanup();
    serveTv(mixed);
    openTv("/tv?board=3");
    expect(await screen.findByRole("region", { name: "변동 현황" })).toHaveTextContent("▲ 1건 (직전 30일)");
    cleanup();
    serveTv(mixed);
    openTv("/tv?view=all");
    const usage = within(await screen.findByTestId("tv-all")).getByTestId("usage-numbers");
    expect(usage).toHaveTextContent("▲ 6 (직전 30일)");
    expect(usage).not.toHaveTextContent("▲ 8 (직전");
  });

  it("board 6 puts 신규 n개 at the right of the split bar card head, and 신규 - without a number [f7-42 ⓐ]", async () => {
    serveTv();
    openTv("/tv?board=6");
    const board = await screen.findByRole("region", { name: "회수 목록" });
    const head = within(board).getByText("회수 대상 → 회수, 남은 대상");
    const note = head.lastElementChild as HTMLElement;
    expect(note.textContent).toBe("신규 2개");
    expect(note.style.fontSize).toBe("28px");
    expect(note.style.color).toBe(cssColor(C.ink3));
    expect(within(board).getByTestId("reclaim-split")).not.toHaveTextContent("신규");
    cleanup();
    serveTv(emptyReclaimTv);
    openTv("/tv?board=6");
    const empty = await screen.findByRole("region", { name: "회수 목록" });
    expect(within(empty).getByText("회수 대상 → 회수, 남은 대상").lastElementChild?.textContent).toBe("신규 -");
  });

  it("renames 많이 쓰는 곳 상위 5 and 계정 업무 흐름 and puts the period on the flow card [RETITLE, REWORD]", async () => {
    serveTv();
    openTv("/tv?board=2");
    await screen.findByRole("region", { name: "사용량 현황" });
    expect(within(stage()).getByText("활동 상위 5")).toBeInTheDocument();
    expect(stage()).not.toHaveTextContent("많이 쓰는 곳");
    cleanup();
    serveTv();
    openTv("/tv?board=3");
    await screen.findByRole("region", { name: "변동 현황" });
    expect(within(stage()).getByText("계정 변동 흐름")).toHaveTextContent(/^계정 변동 흐름최근 30일$/);
    expect(stage()).not.toHaveTextContent("계정 업무 흐름");
  });

  it.each(["/tv?board=1", "/tv?board=2", "/tv?board=3", "/tv?board=4", "/tv?board=5", "/tv?board=6", "/tv?view=all"])(
    "%s never shows 검토 대상, 많이 쓰는 곳 상위 5 or 계정 업무 흐름 [6.4 끝 기준]",
    async (path) => {
      serveTv();
      openTv(path);
      await shown();
      expect(stage()).not.toHaveTextContent(/검토 대상|많이 쓰는 곳 상위 5|계정 업무 흐름/);
    },
  );

  it("board 6 names the reclaimed list as 최근 n개 가운데 m개 and just 최근 m개 when they match [REWORD]", async () => {
    serveTv();
    openTv("/tv?board=6");
    const board = await screen.findByRole("region", { name: "회수 목록" });
    expect(board).toHaveTextContent("최근 4개 가운데 1개");
    cleanup();
    const base = buildTv();
    serveTv(() => ({ ...base, reclaim_total: { ...base.reclaim_total, reclaimed: 1 } }));
    openTv("/tv?board=6");
    const again = await screen.findByRole("region", { name: "회수 목록" });
    expect(again).toHaveTextContent("최근 1개");
    expect(again).not.toHaveTextContent("가운데");
  });

  it("board 1 tool card drops the 계정 column and the bar and names the ring Jira 계정 n [board_1]", async () => {
    serveTv();
    openTv("/tv?board=1");
    const board = await screen.findByRole("region", { name: "이용자 현황" });
    const card = within(board).getByText("도구별 계정 구성").parentElement as HTMLElement;
    expect(within(card).getByText("Jira 계정 12")).toBeInTheDocument();
    expect(within(card).getByText("Smartsheet 계정 10")).toBeInTheDocument();
    expect(within(card).queryByText("계정")).toBeNull();
    expect(Array.from(card.querySelectorAll("div")).filter((el) => el.style.height === "34px")).toEqual([]);
    const row = within(card).getAllByText("사용")[0].parentElement as HTMLElement;
    expect(row.children).toHaveLength(2);
    expect(row.style.justifyContent).toBe("flex-start");
    expect(row.style.gap).toBe("59px");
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

  it("board 3 lists at most 5 recent changes with 1.2 line height badges and a chip legend [board_3]", async () => {
    serveTv(sevenRecentTv);
    openTv("/tv?board=3");
    const board = await screen.findByRole("region", { name: "변동 현황" });
    const list = within(board).getByRole("table");
    expect(list.querySelectorAll("tr")).toHaveLength(5);
    within(list).getAllByText("수정").forEach((badge) => expect(badge.style.lineHeight).toBe("1.2"));
    expect(board).not.toHaveTextContent("초록 생성, 노랑 수정, 빨강 삭제");
    const legend = within(board).getByTestId("strip-legend");
    expect(legend).toHaveTextContent(/^생성수정삭제$/);
    expect(Array.from(legend.querySelectorAll("i")).map((dot) => dot.style.background)).toEqual([C.ok, C.warn, C.bad].map(cssColor));
    expect(legend.style.fontSize).toBe("28px");
  });

  it("board 6 splits 회수 and 남은 대상 in one bar, green and red, and marks the list tool with a dot [board_6]", async () => {
    serveTv();
    openTv("/tv?board=6");
    const board = await screen.findByRole("region", { name: "회수 목록" });
    expect(within(board).queryByTestId("reclaim-flow")).toBeNull();
    const split = within(board).getByTestId("reclaim-split");
    const parts = Array.from(split.children) as HTMLElement[];
    expect(parts.map((part) => part.textContent)).toEqual(["회수 4", "남은 대상 6"]);
    expect(parts.map((part) => part.style.flexGrow)).toEqual(["4", "6"]);
    expect(parts.map((part) => part.style.background)).toEqual([C.ok, C.bad].map(cssColor));
    expect(split.style.height).toBe("66px");
    expect(split.style.fontSize).toBe("32px");
    const list = within(board).getByRole("table");
    const dot = list.querySelector("[data-tool-dot]") as HTMLElement;
    expect(dot.style.background).toBe(cssColor(C.jira));
    expect(dot.parentElement).toHaveTextContent(/^Jira$/);
    expect((dot.parentElement as HTMLElement).style.color).toBe(cssColor(C.ink));
    expect(list.innerHTML).not.toMatch(/border-radius: 999px/);
  });

  it("board 6 drops a zero part of the split bar and has no bar without numbers [board_6]", async () => {
    const base = buildTv();
    serveTv(() => ({ ...base, reclaim_total: { ...base.reclaim_total, reclaimed: 0 } }));
    openTv("/tv?board=6");
    const board = await screen.findByRole("region", { name: "회수 목록" });
    expect(Array.from(within(board).getByTestId("reclaim-split").children).map((part) => part.textContent)).toEqual(["남은 대상 6"]);
    cleanup();
    serveTv(emptyReclaimTv);
    openTv("/tv?board=6");
    const empty = await screen.findByRole("region", { name: "회수 목록" });
    expect(within(empty).queryByTestId("reclaim-split")).toBeNull();
  });

  it("the combined view paints numbers ink with one red number per cell and puts tool dots by Jira 티켓 and Smartsheet 행 [all_view]", async () => {
    serveTv();
    openTv("/tv?view=all");
    const all = await screen.findByTestId("tv-all");
    const usage = within(all).getByTestId("usage-numbers");
    Array.from(usage.querySelectorAll("[data-big]")).forEach((big) => expect((big as HTMLElement).style.color).toBe(cssColor(C.ink)));
    const dots = Array.from(usage.querySelectorAll("[data-tool-dot]")) as HTMLElement[];
    expect(dots.map((dot) => dot.style.background)).toEqual([C.jira, C.ss].map(cssColor));
    expect(dots.map((dot) => dot.parentElement?.textContent)).toEqual(["Jira 티켓", "Smartsheet 행"]);
    dots.forEach((dot) => expect(dot.style.width).toBe("15px"));
    const numberOf = (cell: HTMLElement, label: string) => within(cell).getByText(label).previousElementSibling as HTMLElement;
    const seats = within(all).getByRole("region", { name: "계정 정리" });
    expect(numberOf(seats, "미사용 계정").style.color).toBe(cssColor(C.badInk));
    expect(numberOf(seats, "해제 누적").style.color).toBe(cssColor(C.ink));
    const reclaim = within(all).getByRole("region", { name: "회수 목록" });
    expect(numberOf(reclaim, "회수율 40%").style.color).toBe(cssColor(C.ink));
    expect(numberOf(reclaim, "신규").style.color).toBe(cssColor(C.ink));
  });

  it("the combined money cell keeps only 새는 돈 red [all_view]", async () => {
    serveTv(() => buildTv({ money: syntheticMoney }));
    openTv("/tv?view=all");
    const cell = within(await screen.findByTestId("tv-all")).getByRole("region", { name: "돈" });
    const numbers = Array.from(cell.querySelectorAll("span")).filter((span) => span.style.fontSize === "54px");
    expect(numbers.map((span) => span.style.color)).toEqual([C.badInk, C.ink].map(cssColor));
  });

  it("deltas are written in ok-ink and bad-ink [delta_colors]", async () => {
    serveTv();
    openTv("/tv?board=1");
    const board = await screen.findByRole("region", { name: "이용자 현황" });
    const changes = (Array.from(board.querySelectorAll("[data-change]")) as HTMLElement[]).filter((change) => /[▲▼]/.test(change.textContent ?? ""));
    expect(changes.length).toBeGreaterThan(0);
    changes.forEach((change) => expect([cssColor(C.okInk), cssColor(C.badInk), cssColor(C.ink3)]).toContain(change.style.color));
    press("a");
    const all = await screen.findByTestId("tv-all");
    const arrows = Array.from(all.querySelectorAll("span")).filter((span) => span.firstChild?.nodeType === Node.TEXT_NODE && /^[▲▼]/.test(span.firstChild.textContent ?? ""));
    expect(arrows.length).toBeGreaterThan(0);
    arrows.forEach((arrow) => expect([cssColor(C.okInk), cssColor(C.badInk)]).toContain(arrow.style.color));
  });

  it("the header clock is 36px semibold ink and 갱신 has no seconds [header_clock]", async () => {
    serveTv();
    openTv("/tv?board=1");
    await screen.findByTestId("tv-board");
    const clock = within(screen.getByRole("banner")).getByText(/^\d\d:\d\d$/);
    expect(clock.style.fontSize).toBe("36px");
    expect(clock.style.fontWeight).toBe("600");
    expect(clock.style.color).toBe(cssColor(C.ink));
    expect(screen.getByRole("banner")).not.toHaveTextContent(/갱신 \d\d:\d\d:\d\d/);
  });

  it("board 5 table head keeps only 미사용 먼저, 전체 stays once next to the big number [f7-34]", async () => {
    serveTv();
    openTv("/tv?board=5");
    const board = await screen.findByRole("region", { name: "미사용 현황" });
    expect(within(board).getByText("사람별 사용 상태")).toHaveTextContent(/^사람별 사용 상태미사용 먼저$/);
    expect(board.textContent?.match(/전체/g)).toHaveLength(1);
  });
});
