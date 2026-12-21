import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { buildDashboard, jiraTool, serveDashboard, smartsheetTool } from "../test/fixtures/dashboard";
import { renderApp } from "../test/renderApp";
import { palette } from "../styles/tokens";
import { PDF_CLOSE_MS, pdfFileName } from "./exportPdf";

type Shot = { theme: string | null; rootTheme: string | null; page: string; text: string; connected: boolean; charts: number };

const pdf = vi.hoisted(() => ({
  shots: [] as Shot[],
  saves: [] as string[],
  fail: null as Error | null,
}));

vi.mock("html2canvas", () => ({
  default: async (el: HTMLElement) => {
    pdf.shots.push({
      theme: el.getAttribute("data-theme"),
      rootTheme: document.documentElement.getAttribute("data-theme"),
      page: el.style.getPropertyValue("--color-page"),
      text: el.textContent ?? "",
      connected: el.isConnected,
      charts: el.querySelectorAll("[data-chart]").length,
    });
    if (pdf.fail) throw pdf.fail;
    return { width: 1280, height: 4000, toDataURL: () => "data:image/jpeg;base64,AA" };
  },
}));

vi.mock("jspdf", () => ({
  jsPDF: class {
    addImage() {}
    save(name: string) {
      pdf.saves.push(name);
    }
  },
}));

beforeEach(() => {
  pdf.shots.length = 0;
  pdf.saves.length = 0;
  pdf.fail = null;
});

async function openMenu() {
  const button = await screen.findByRole("button", { name: "PDF 저장" });
  await waitFor(() => expect(button).toBeEnabled());
  await userEvent.click(button);
  return screen.getByRole("dialog", { name: "PDF 저장 범위" });
}

function recordStatus() {
  const status = screen.getByRole("status");
  const seen: string[] = [];
  const observer = new MutationObserver(() => {
    const text = status.textContent ?? "";
    if (text && seen[seen.length - 1] !== text) seen.push(text);
  });
  observer.observe(status, { childList: true, characterData: true, subtree: true });
  return seen;
}

async function save(scope: "전체" | "요약만") {
  await openMenu();
  await userEvent.click(screen.getByRole("radio", { name: new RegExp(`^${scope}`) }));
  const seen = recordStatus();
  await userEvent.click(screen.getByRole("button", { name: "저장" }));
  await screen.findByText(/저장됨|PDF를 만들지 못했습니다/);
  return seen;
}

const stamp = new Date("2027-01-15T17:00:00+09:00").getTime();

describe("pdf file name", () => {
  it("stamps the KST time and marks the summary", () => {
    expect(pdfFileName(stamp, "all")).toBe("Jira_Smartsheet_사용률현황_20270115_1700.pdf");
    expect(pdfFileName(stamp, "sum")).toBe("Jira_Smartsheet_사용률현황_20270115_1700_요약.pdf");
  });
});

const PAST = "from=2026-11-01&to=2026-11-10";

describe("pdf contents", () => {
  it("full: header with the query period, overview, people, activity and criteria in light [f5-2차-9 A5-17 A4-17]", async () => {
    const requests = serveDashboard();
    renderApp(`/activity?${PAST}`);
    await save("전체");
    const asked = new Set(requests.map((period) => `${period.from}~${period.to}`));
    expect([...asked].sort()).toEqual(["2026-10-22~2026-10-31", "2026-11-01~2026-11-10"]);
    const [shot] = pdf.shots;
    for (const card of ["두 도구 교차", "일별 활동", "활동 집중도", "미사용 기간 분포", "요일 리듬"]) expect(shot.text).toContain(card);
    expect(shot.text).toContain("2026.11.01 - 2026.11.10 (10일)");
    for (const heading of ["개요", "사람별 현황", "프로젝트별 현황", "활용 현황", "판단 기준"]) expect(shot.text).toContain(heading);
    expect(shot.text).toContain("사용자 01");
    expect(shot.charts).toBeGreaterThanOrEqual(2);
    expect(shot.theme).toBe("light");
  });

  it("summary: no names and no emails, no people section [A4-17]", async () => {
    serveDashboard();
    renderApp(`/people?${PAST}`);
    await save("요약만");
    const [shot] = pdf.shots;
    expect(shot.text).toContain("2026.11.01 - 2026.11.10 (10일)");
    expect(shot.text).toContain("개요");
    expect(shot.text).toContain("활용 현황");
    expect(shot.text).toContain("판단 기준");
    expect(shot.text).not.toContain("사람별 현황");
    expect(shot.text).not.toContain("프로젝트별 현황");
    expect(shot.text).not.toMatch(/사용자 \d\d/);
    expect(shot.text).not.toContain("example.test");
    expect(shot.text).not.toMatch(/user\d\d/);
  });

  it("full shows 외 n건 under cut tables and no show-all or day picker controls [A4-10]", async () => {
    serveDashboard((period) => {
      const jira = jiraTool(period);
      const tree = Array.from({ length: 7 }, (_, index) => ({
        id: `j:${index + 1}`,
        name: `스페이스 ${index + 1}`,
        value: 70 - index,
        people: 1,
        last_days: 0,
        children: [],
      }));
      const reclaimedList = Array.from({ length: 9 }, (_, index) => ({
        ...jira.reclaim.reclaimed_list[0],
        name: `회수 ${index + 1}`,
        email: `gone${index + 1}@example.test`,
      }));
      const risk = Array.from({ length: 9 }, (_, index) => ({
        t: `작업 ${index + 1}`,
        sh: "시트 가",
        as: "",
        ro: "R",
        desc: "",
        st: "",
        m: null,
      }));
      return buildDashboard(period, {
        tools: {
          jira: jiraTool(period, { tree, quiet: [], reclaim: { ...jira.reclaim, reclaimed_list: reclaimedList } }),
          smartsheet: smartsheetTool(period),
        },
        risk,
      });
    });
    renderApp(`/?${PAST}`);
    await save("전체");
    const [shot] = pdf.shots;
    expect(shot.text).toContain("외 2건");
    expect(shot.text).toContain("외 4건");
    expect(shot.text).toContain("외 3건");
    expect(shot.text).not.toContain("전체 보기");
    expect(shot.text).not.toContain("접기");
    expect(shot.text).not.toContain("날짜 고르기");
  });

  it("full follows the people filter and search in the URL", async () => {
    serveDashboard();
    renderApp(`/people?${PAST}&q=${encodeURIComponent("사용자 02")}`);
    await save("전체");
    const [shot] = pdf.shots;
    expect(shot.text).toContain("사용자 02");
    expect(shot.text).not.toContain("사용자 01");
  });

  it("full follows the projects tool and filter from that tab", async () => {
    serveDashboard();
    renderApp(`/projects?${PAST}&tool=s&f=quiet`);
    await screen.findByRole("table", { name: "프로젝트별 현황" });
    await save("전체");
    const section = pdf.shots[0].text.split("프로젝트별 현황")[1].split("활용 현황")[0];
    expect(section).toContain("Smartsheet");
    expect(section).toContain("시트 나");
    expect(section).not.toContain("시트 가");
  });

  it("full keeps the people tool from the people tab", async () => {
    serveDashboard();
    const router = renderApp(`/people?${PAST}&tool=s`);
    await screen.findByRole("heading", { name: "사람별 현황" });
    await userEvent.click(screen.getByRole("link", { name: "활용 현황" }));
    await screen.findByRole("heading", { name: "활용 현황" });
    expect(router.state.location.search).not.toContain("tool");
    await save("전체");
    const section = pdf.shots[0].text.split("사람별 현황")[1].split("프로젝트별 현황")[0];
    expect(section).toContain("사용자 01");
    expect(section).not.toContain("사용자 02");
    expect(section).not.toContain("활동 티켓");
  });

  it("uses the changed period right away without a second period", async () => {
    const requests = serveDashboard();
    const router = renderApp(`/activity?${PAST}`);
    await screen.findByRole("heading", { name: "활용 현황" });
    await act(() => router.navigate("/activity?from=2026-10-01&to=2026-10-05"));
    await waitFor(() => expect(requests.at(-1)).toEqual({ from: "2026-10-01", to: "2026-10-05" }));
    await save("요약만");
    expect(pdf.shots[0].text).toContain("2026.10.01 - 2026.10.05 (5일)");
  });
});

describe("pdf menu", () => {
  it("opens a dropdown with the two scopes and focuses the checked one", async () => {
    serveDashboard();
    renderApp("/activity");
    const panel = await openMenu();
    expect(panel).toHaveTextContent("사람별 현황 (지금 필터 · 검색 그대로)");
    expect(panel).toHaveTextContent("도구별 사용률 · 활용 현황 · 이름과 이메일 제외");
    expect(screen.getByRole("radio", { name: /^전체/ })).toHaveFocus();
    expect(screen.getByRole("button", { name: "취소" })).toBeInTheDocument();
  });

  it("closes with Esc and with cancel", async () => {
    serveDashboard();
    renderApp("/");
    await openMenu();
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog", { name: "PDF 저장 범위" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "PDF 저장" })).toHaveFocus();
    await openMenu();
    await userEvent.click(screen.getByRole("button", { name: "취소" }));
    expect(screen.queryByRole("dialog", { name: "PDF 저장 범위" })).not.toBeInTheDocument();
  });

  it("saves in the light theme with the five progress texts and the save time in the name", async () => {
    localStorage.setItem("ix-theme", "dark");
    document.documentElement.setAttribute("data-theme", "dark");
    serveDashboard();
    renderApp("/activity");
    await openMenu();
    await userEvent.click(screen.getByRole("radio", { name: /^전체/ }));
    const seen = recordStatus();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(stamp);
    try {
      await userEvent.click(screen.getByRole("button", { name: "저장" }));
      await screen.findByText(/저장됨|PDF를 만들지 못했습니다/);
    } finally {
      vi.useRealTimers();
    }
    expect(seen).toEqual(["저장 기능 확인 중", "PDF 만드는 중", "저장 확인 창에서 허용", "저장됨"]);
    expect(pdf.saves).toEqual(["Jira_Smartsheet_사용률현황_20270115_1700.pdf"]);
    const [shot] = pdf.shots;
    expect(shot.connected).toBe(true);
    expect(shot.theme).toBe("light");
    expect(shot.rootTheme).toBe("dark");
    expect(shot.page).toBe(palette.light.page);
    expect(shot.text).toContain("Jira · Smartsheet 사용률 현황");
    expect(document.querySelector("[data-print-view]")).toBeNull();
  });

  it("closes 1.5 seconds after saving", async () => {
    serveDashboard();
    renderApp("/");
    await save("요약만");
    const savedAt = Date.now();
    expect(screen.getByRole("dialog", { name: "PDF 저장 범위" })).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "PDF 저장 범위" })).not.toBeInTheDocument(), {
      timeout: PDF_CLOSE_MS + 1000,
    });
    expect(Date.now() - savedAt).toBeGreaterThanOrEqual(PDF_CLOSE_MS - 100);
    expect(screen.getByRole("button", { name: "PDF 저장" })).toHaveFocus();
  });

  it("gives the same summary from any route", async () => {
    serveDashboard();
    const router = renderApp("/people");
    await save("요약만");
    await act(() => router.navigate("/criteria"));
    await screen.findByRole("heading", { name: "판단 기준" });
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "PDF 저장 범위" })).not.toBeInTheDocument(), {
      timeout: PDF_CLOSE_MS + 1000,
    });
    await save("요약만");
    expect(pdf.saves).toHaveLength(2);
    pdf.saves.forEach((name) => expect(name).toMatch(/^Jira_Smartsheet_사용률현황_\d{8}_\d{4}_요약\.pdf$/));
    const [first, second] = pdf.shots;
    expect(first.text).toBe(second.text);
  });

  it("shows the failure reason and keeps the menu open", async () => {
    pdf.fail = new Error("캔버스 오류");
    serveDashboard();
    renderApp("/");
    await save("전체");
    expect(screen.getByRole("status")).toHaveTextContent("PDF를 만들지 못했습니다 · 캔버스 오류");
    expect(screen.getByRole("button", { name: "다시 시도" })).toBeInTheDocument();
    expect(pdf.saves).toEqual([]);
    expect(screen.getByRole("dialog", { name: "PDF 저장 범위" })).toBeInTheDocument();
    expect(document.querySelector("[data-print-view]")).toBeNull();
  });
});
