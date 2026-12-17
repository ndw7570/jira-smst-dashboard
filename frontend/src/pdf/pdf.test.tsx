import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { LIGHT } from "../components/charts/palette";
import { golden, renderApp, serveDashboard } from "../test/charts";
import { PDF_CLOSE_MS, pdfFileName } from "./exportPdf";

vi.mock("react-chartjs-2", () => import("../test/chartMock"));

type Shot = { theme: string | null; rootTheme: string | null; text: string; persons: number; details: number; connected: boolean; barColors: string[] };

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
      persons: el.querySelectorAll("tr[data-person]").length,
      details: (el.textContent ?? "").split("Jira 참여 스페이스").length - 1,
      connected: el.isConnected,
      barColors: [...el.querySelectorAll("canvas[data-chart='bar']")].map((c) => c.getAttribute("data-colors") ?? ""),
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

const names = golden.persons.map((p) => p.name);
const emails = golden.persons.flatMap((p) => (p.email ? [p.email, p.email.split("@")[0]] : []));

describe("pdf file name", () => {
  it("stamps R.now and marks the summary", () => {
    expect(pdfFileName(golden.now, "all")).toBe("Jira_Smartsheet_사용률현황_20270115_1700.pdf");
    expect(pdfFileName(golden.now, "sum")).toBe("Jira_Smartsheet_사용률현황_20270115_1700_요약.pdf");
  });
});

describe("pdf menu", () => {
  it("opens a dropdown with the two scopes and focuses the checked one", async () => {
    serveDashboard(golden);
    renderApp("/activity");
    const panel = await openMenu();
    expect(panel).toHaveTextContent("사람별 현황 · 참여 프로젝트 포함 · 현재 선택한 필터와 검색 기준");
    expect(panel).toHaveTextContent("도구별 사용률 · 활용 현황 · 이름과 이메일 제외");
    expect(screen.getByRole("radio", { name: /^전체/ })).toHaveFocus();
    expect(screen.getByRole("button", { name: "취소" })).toBeInTheDocument();
  });

  it("closes with Esc and with cancel", async () => {
    serveDashboard(golden);
    renderApp("/");
    await openMenu();
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog", { name: "PDF 저장 범위" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "PDF 저장" })).toHaveFocus();
    await openMenu();
    await userEvent.click(screen.getByRole("button", { name: "취소" }));
    expect(screen.queryByRole("dialog", { name: "PDF 저장 범위" })).not.toBeInTheDocument();
  });

  it("saves everything in the light theme with people expanded, criteria and the five progress texts", async () => {
    localStorage.setItem("ix-theme", "dark");
    document.documentElement.setAttribute("data-theme", "dark");
    serveDashboard(golden);
    const router = renderApp("/people?f=none&sort=jst:desc");
    await screen.findByRole("table");
    await act(() => router.navigate("/activity"));
    const seen = await save("전체");
    expect(seen).toEqual(["저장 기능 확인 중", "PDF 만드는 중", "저장 확인 창에서 허용해 주세요", "저장했습니다"]);
    expect(pdf.saves).toEqual(["Jira_Smartsheet_사용률현황_20270115_1700.pdf"]);
    const [shot] = pdf.shots;
    expect(shot.connected).toBe(true);
    expect(shot.theme).toBe("light");
    expect(shot.rootTheme).toBe("dark");
    expect(shot.barColors).toEqual([LIGHT.jira, LIGHT.smartsheet]);
    expect(shot.persons).toBeGreaterThan(0);
    expect(shot.details).toBe(shot.persons);
    expect(shot.text).toContain("표시 기준: 미사용 · 정렬: Jira 상태 내림차순 · 참여 프로젝트:");
    expect(shot.text).toContain("Jira 최근 30일 담당 · 등록 작업, Smartsheet 최근 30일 수정 · 작성 행 기준");
    expect(shot.text).toContain("사용률: 기간 내 활동 인원 ÷ 대상 인원");
    ["도구별 사용률", "사람별 현황", "활용 현황", "판단 기준"].forEach((t) => expect(shot.text).toContain(t));
    expect(document.querySelector("[data-print-view]")).toBeNull();
  });

  it("closes 1.5 seconds after saving", async () => {
    serveDashboard(golden);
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

  it("leaves names and emails out of the summary and gives the same summary from any route", async () => {
    serveDashboard(golden);
    const router = renderApp("/people");
    await screen.findByRole("table");
    await save("요약만");
    await act(() => router.navigate("/criteria"));
    await screen.findByRole("heading", { name: "판단 기준 · 데이터 출처" });
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "PDF 저장 범위" })).not.toBeInTheDocument(), {
      timeout: PDF_CLOSE_MS + 1000,
    });
    await save("요약만");
    expect(pdf.saves).toEqual([
      "Jira_Smartsheet_사용률현황_20270115_1700_요약.pdf",
      "Jira_Smartsheet_사용률현황_20270115_1700_요약.pdf",
    ]);
    const [first, second] = pdf.shots;
    expect(first.text).toBe(second.text);
    expect(first.persons).toBe(0);
    expect(first.text).not.toContain("표시 기준:");
    expect(first.text).toContain("활용 현황");
    expect(first.text).toContain("판단 기준");
    [...names, ...emails].forEach((value) => expect(first.text).not.toContain(value));
  });

  it("shows the failure reason and keeps the menu open", async () => {
    pdf.fail = new Error("캔버스 오류");
    serveDashboard(golden);
    renderApp("/");
    await save("전체");
    expect(screen.getByRole("status")).toHaveTextContent("저장하지 못했습니다. 캔버스 오류");
    expect(pdf.saves).toEqual([]);
    expect(screen.getByRole("dialog", { name: "PDF 저장 범위" })).toBeInTheDocument();
    expect(document.querySelector("[data-print-view]")).toBeNull();
  });
});
