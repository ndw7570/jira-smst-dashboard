import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { http } from "msw";
import { RouterProvider, createMemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { routes } from "../router";
import { buildTv, serveTv, syntheticMoney } from "../test/fixtures/tv";
import { fail, ok, server } from "../test/server";
import { setViewport } from "../test/viewport";
import { parseTvParams } from "./params";

const CURRENCY = /\d\s*(원|만원)/;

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
    expect(await screen.findByRole("heading", { name: "계정 현황" })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/tv");
    expect(requests[0].headers.get("Authorization")).toBeNull();
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
  });

  it("shows 찾을 수 없음 when the api answers 404", async () => {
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
    await advance(20_000);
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
  it("moves to the next board every 30 seconds and wraps 6 to 1", async () => {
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

  it("pauses and resumes with the space key", async () => {
    serveTv();
    openTv();
    await screen.findByTestId("tv-board");
    press(" ");
    await advance(90_000);
    expect(boardNumber()).toBe("1");
    expect(screen.getByTestId("tv-board-name")).toHaveTextContent("멈춤");
    press(" ");
    await advance(30_000);
    expect(boardNumber()).toBe("2");
  });

  it("stays on board 3 with ?board=3", async () => {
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
  it("refetches every 20 seconds", async () => {
    const requests = serveTv();
    openTv();
    await screen.findByTestId("tv-board");
    expect(requests).toHaveLength(1);
    await advance(20_000);
    await waitFor(() => expect(requests).toHaveLength(2));
    await advance(20_000);
    await waitFor(() => expect(requests).toHaveLength(3));
  });

  it("shows 데이터 멈춤 after 60 seconds without success, keeps the data, and clears on success", async () => {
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
    await advance(20_000);
    await waitFor(() => expect(calls).toBe(1));
    await advance(20_000);
    await waitFor(() => expect(calls).toBe(2));
    await advance(19_000);
    expect(screen.queryByText(/데이터 멈춤/)).not.toBeInTheDocument();
    await advance(2_000);
    expect(await screen.findByText(/데이터 멈춤/)).toBeInTheDocument();
    expect(screen.getByTestId("tv-board")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "계정 현황" })).toBeInTheDocument();

    server.use(http.get("*/api/usage/tv/", () => ok(buildTv())));
    await advance(20_000);
    await waitFor(() => expect(screen.queryByText(/데이터 멈춤/)).not.toBeInTheDocument());
  });

  it("shows the update time HH:mm:ss in the header", async () => {
    serveTv();
    openTv();
    await screen.findByTestId("tv-board");
    expect(screen.getByRole("banner")).toHaveTextContent("갱신 10:00:00");
  });
});

describe("combined view", () => {
  it("stays combined after 30 seconds and A toggles to rotation and back", async () => {
    serveTv();
    openTv("/tv?view=all");
    expect(await screen.findByTestId("tv-all")).toBeInTheDocument();
    await advance(31_000);
    expect(screen.getByTestId("tv-all")).toBeInTheDocument();
    for (const title of ["계정 현황", "사용량 현황", "좌석 정리", "변동 현황", "회수 목록", "개인별 현황"]) {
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

  it("shows the same headline numbers as the boards", async () => {
    serveTv(() => buildTv({ money: syntheticMoney }));
    openTv("/tv?view=all");
    const all = await screen.findByTestId("tv-all");
    const accounts = within(all).getByRole("region", { name: "계정 현황" });
    expect(accounts).toHaveTextContent("64%");
    const usage = within(all).getByRole("region", { name: "사용량 현황" });
    expect(usage).toHaveTextContent("140");
    const events = within(all).getByTestId("event-flow");
    expect(events).toHaveTextContent("생성 1");
    const money = within(all).getByRole("region", { name: "돈" });
    expect(money).toHaveTextContent("12만원");
    const persons = within(all).getByRole("region", { name: "개인별 현황" });
    expect(persons).toHaveTextContent("10사용");
    expect(persons).toHaveTextContent("5미사용");
    const reclaim = within(all).getByRole("region", { name: "회수 목록" });
    expect(reclaim).toHaveTextContent("4명 회수");
  });
});

describe("boards", () => {
  it("board 3 shows 1 · 1 · 1 in the flow for added, changed and removed", async () => {
    serveTv();
    openTv("/tv?board=3");
    const flow = await screen.findByTestId("event-flow");
    expect(within(flow).getByText("생성 1")).toBeInTheDocument();
    expect(within(flow).getByText("수정 1")).toBeInTheDocument();
    expect(within(flow).getByText("삭제 1")).toBeInTheDocument();
  });

  it("board 4 becomes 좌석 정리 with no currency when money is null", async () => {
    serveTv();
    openTv("/tv?board=4");
    expect(await screen.findByRole("heading", { name: "좌석 정리" })).toBeInTheDocument();
    expect(stage().textContent).not.toMatch(CURRENCY);
    expect(stage()).toHaveTextContent("미사용 좌석");
    expect(stage()).toHaveTextContent("해제한 좌석 · 누적");
  });

  it("the combined view has no currency when money is null", async () => {
    serveTv();
    openTv("/tv?view=all");
    await screen.findByTestId("tv-all");
    expect(stage().textContent).not.toMatch(CURRENCY);
  });

  it("board 4 draws the money waterfall whose four steps add up to the end", async () => {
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

  it.each([1, 2, 3, 4, 5, 6])("board %i has no font under 28px", async (n) => {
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

  it("keeps text inside the 48px safe area", async () => {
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

describe("stage", () => {
  it.each([
    [[1920, 1080], "scale(1)"],
    [[3840, 2160], "scale(2)"],
    [[1280, 720], `scale(${1280 / 1920})`],
    [[2560, 1080], "scale(1)"],
  ] as const)("keeps the 16:9 stage at %j", async (size, transform) => {
    serveTv();
    openTv("/tv", { size: [size[0], size[1]] });
    await screen.findByTestId("tv-board");
    expect(stage().style.transform).toBe(transform);
  });

  it("fills the width with ?fit=fill", async () => {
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

