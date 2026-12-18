import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { serveDashboard } from "../test/fixtures/dashboard";
import { renderApp } from "../test/renderApp";
import { PDF_CLOSE_MS, pdfFileName } from "./exportPdf";

type Shot = { theme: string | null; rootTheme: string | null; text: string; connected: boolean };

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
      text: el.textContent ?? "",
      connected: el.isConnected,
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
  await screen.findByText(/저장했습니다|저장하지 못했습니다/);
  return seen;
}

const stamp = new Date("2027-01-15T17:00:00+09:00").getTime();

describe("pdf file name", () => {
  it("stamps the KST time and marks the summary", () => {
    expect(pdfFileName(stamp, "all")).toBe("Jira_Smartsheet_사용률현황_20270115_1700.pdf");
    expect(pdfFileName(stamp, "sum")).toBe("Jira_Smartsheet_사용률현황_20270115_1700_요약.pdf");
  });
});

describe("pdf menu", () => {
  it("opens a dropdown with the two scopes and focuses the checked one", async () => {
    serveDashboard();
    renderApp("/activity");
    const panel = await openMenu();
    expect(panel).toHaveTextContent("사람별 현황 · 참여 프로젝트 포함 · 현재 선택한 필터와 검색 기준");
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
      await screen.findByText(/저장했습니다|저장하지 못했습니다/);
    } finally {
      vi.useRealTimers();
    }
    expect(seen).toEqual(["저장 기능 확인 중", "PDF 만드는 중", "저장 확인 창에서 허용해 주세요", "저장했습니다"]);
    expect(pdf.saves).toEqual(["Jira_Smartsheet_사용률현황_20270115_1700.pdf"]);
    const [shot] = pdf.shots;
    expect(shot.connected).toBe(true);
    expect(shot.theme).toBe("light");
    expect(shot.rootTheme).toBe("dark");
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
    expect(screen.getByRole("status")).toHaveTextContent("저장하지 못했습니다. 캔버스 오류");
    expect(pdf.saves).toEqual([]);
    expect(screen.getByRole("dialog", { name: "PDF 저장 범위" })).toBeInTheDocument();
    expect(document.querySelector("[data-print-view]")).toBeNull();
  });
});
