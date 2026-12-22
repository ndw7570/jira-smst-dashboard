import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { serveDashboard } from "../test/fixtures/dashboard";
import { person, serveUnit, unitOf } from "../test/fixtures/unit";
import { renderApp } from "../test/renderApp";

const PATH = "/?from=2026-12-01&to=2026-12-10";

async function jiraRow(name = /스페이스 가/) {
  const card = await screen.findByRole("region", { name: "Jira 프로젝트" });
  return within(card).getByRole("row", { name });
}

async function ssRow() {
  const card = await screen.findByRole("region", { name: "Smartsheet 시트" });
  return within(card).getByRole("row", { name: /시트 가/ });
}

function backdrop() {
  const element = document.querySelector<HTMLElement>("[data-unit-backdrop]");
  if (!element) throw new Error("backdrop missing");
  return element;
}

async function openFromKeyboard(row: HTMLElement) {
  row.focus();
  await userEvent.keyboard("{Enter}");
  return screen.findByRole("dialog");
}

describe("participants panel #19", () => {
  it("opens from a table row with Enter, focuses 닫기 and asks for the unit once [A4-8 A5-19]", async () => {
    serveDashboard();
    const requests = serveUnit();
    renderApp(PATH);
    const row = await jiraRow();
    expect(row).toHaveTextContent("4명");

    const panel = await openFromKeyboard(row);

    expect(panel).toHaveAttribute("aria-modal", "true");
    expect(panel).toHaveAccessibleName("스페이스 가");
    expect(within(panel).getByRole("button", { name: "닫기" })).toHaveFocus();
    expect(panel).toHaveTextContent("Jira 스페이스 (12.01 - 12.10)");
    await waitFor(() => expect(panel).toHaveTextContent("참여자4명"));
    expect(panel).toHaveTextContent("활동 건수25");
    expect(panel).toHaveTextContent("최근 활동오늘");
    expect(panel).toHaveTextContent("목록 밖1명");
    const [people, statuses] = within(panel).getAllByRole("table");
    expect(within(people).getAllByRole("row").map((item) => item.textContent)).toEqual([
      "이름활동 건수최근 활동",
      "사용자 01user01291일 전",
      "사용자 02user02281일 전",
      "사용자 03user03271일 전",
    ]);
    expect(within(panel).getByRole("heading", { name: "상태별" })).toBeInTheDocument();
    expect(within(statuses).getAllByRole("row").map((item) => item.textContent)).toEqual(["완료15", "진행 중10"]);
    expect(requests).toEqual([{ id: "j:1", from: "2026-12-01", to: "2026-12-10" }]);
  });

  it("closes with Esc and gives the focus back to the row [A4-8]", async () => {
    serveDashboard();
    serveUnit();
    renderApp(PATH);
    const row = await jiraRow();
    await openFromKeyboard(row);

    await userEvent.keyboard("{Escape}");

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(row).toHaveFocus();
  });

  it("closes with 닫기 and with a click on the backdrop", async () => {
    serveDashboard();
    serveUnit();
    renderApp(PATH);
    const row = await jiraRow();
    await userEvent.click(row);
    const panel = await screen.findByRole("dialog");
    await userEvent.click(within(panel).getByRole("button", { name: "닫기" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(row).toHaveFocus();

    await userEvent.click(row);
    await screen.findByRole("dialog");
    await userEvent.click(backdrop());
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("keeps Tab inside the panel", async () => {
    serveDashboard();
    serveUnit((request) =>
      unitOf(request.id, request.from, request.to, { persons: Array.from({ length: 12 }, (_, index) => person(index + 1)) }),
    );
    renderApp(PATH);
    const panel = await openFromKeyboard(await jiraRow());
    const close = within(panel).getByRole("button", { name: "닫기" });
    const more = await within(panel).findByRole("button", { name: "전체 보기 (12)" });

    await userEvent.tab();
    expect(more).toHaveFocus();
    await userEvent.tab();
    expect(close).toHaveFocus();
    await userEvent.tab({ shift: true });
    expect(more).toHaveFocus();
  });

  it("shows 10 people, then all with 전체 보기 (n) and back with 접기", async () => {
    serveDashboard();
    serveUnit((request) =>
      unitOf(request.id, request.from, request.to, { persons: Array.from({ length: 12 }, (_, index) => person(index + 1)) }),
    );
    renderApp(PATH);
    const panel = await openFromKeyboard(await jiraRow());
    const more = await within(panel).findByRole("button", { name: "전체 보기 (12)" });
    const [people] = within(panel).getAllByRole("table");
    expect(within(people).getAllByRole("row")).toHaveLength(11);

    await userEvent.click(more);
    expect(within(people).getAllByRole("row")).toHaveLength(13);
    expect(more).toHaveAccessibleName("접기");
    await userEvent.click(more);
    expect(within(people).getAllByRole("row")).toHaveLength(11);
  });

  it("says nobody listed was active and leaves out 목록 밖 when it is 0", async () => {
    serveDashboard();
    serveUnit((request) =>
      unitOf(request.id, request.from, request.to, { persons: [], people: 0, items: 3, last_days: 2, outsiders: 0, children: [] }),
    );
    renderApp(PATH);
    const panel = await openFromKeyboard(await jiraRow());
    expect(await within(panel).findByText("이 기간에 활동한 사람 없음")).toBeInTheDocument();
    expect(panel).toHaveTextContent("참여자0명");
    expect(panel).toHaveTextContent("최근 활동2일 전");
    expect(panel).not.toHaveTextContent("목록 밖");
  });

  it("puts 생성 and 사용 시작 lines under the head, and leaves them out when empty [f5-2차-2]", async () => {
    serveDashboard();
    serveUnit((request) =>
      request.id === "s:1"
        ? unitOf(request.id, request.from, request.to, {
            created: { day: "2026-05-01", estimated: false },
            first_activity: { day: "2026-12-02", before_history: false },
          })
        : unitOf(request.id, request.from, request.to),
    );
    renderApp(PATH);
    const panel = await openFromKeyboard(await jiraRow());
    const dates = await within(panel).findByRole("list", { name: "생성과 사용 시작" });
    expect(within(dates).getAllByRole("listitem").map((item) => item.textContent)).toEqual([
      "생성 2026-03-14 (추정)",
      "2026-11-18 이전부터 사용",
    ]);
    await userEvent.click(within(panel).getByRole("button", { name: "닫기" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    const sheet = await openFromKeyboard(await ssRow());
    const sheetDates = await within(sheet).findByRole("list", { name: "생성과 사용 시작" });
    expect(within(sheetDates).getAllByRole("listitem").map((item) => item.textContent)).toEqual([
      "생성 2026-05-01",
      "2026-12-02 부터 사용",
    ]);
    await userEvent.click(await within(sheet).findByRole("button", { name: "‹ 워크스페이스 가" }));
    await waitFor(() => expect(sheet).toHaveAccessibleName("워크스페이스 가"));
    await within(sheet).findByRole("table", { name: "시트" });
    expect(within(sheet).queryByRole("list", { name: "생성과 사용 시작" })).not.toBeInTheDocument();
  });

  it("goes from a sheet to its workspace and back to the sheet with one request each [A4-8]", async () => {
    serveDashboard();
    const requests = serveUnit();
    renderApp(PATH);
    const panel = await openFromKeyboard(await ssRow());
    expect(panel).toHaveAccessibleName("시트 가");
    expect(panel).toHaveTextContent("Smartsheet 시트 (12.01 - 12.10)");

    await userEvent.click(await within(panel).findByRole("button", { name: "‹ 워크스페이스 가" }));

    await waitFor(() => expect(panel).toHaveAccessibleName("워크스페이스 가"));
    expect(panel).toHaveTextContent("Smartsheet 워크스페이스 (12.01 - 12.10)");
    const sheets = await within(panel).findByRole("table", { name: "시트" });
    expect(within(sheets).getAllByRole("row").map((item) => item.textContent)).toEqual(["시트참여자활동 건수", "시트 가5명60›"]);

    await userEvent.click(within(sheets).getByRole("row", { name: /시트 가/ }));

    await waitFor(() => expect(panel).toHaveAccessibleName("시트 가"));
    expect(within(panel).getByRole("heading", { name: "상태별" })).toBeInTheDocument();
    expect(requests.map((request) => request.id)).toEqual(["s:1", "w:1"]);
  });

  it("opens a sheet from an Activity top-10 bar with its id", async () => {
    serveDashboard();
    const requests = serveUnit();
    renderApp("/activity?from=2026-12-01&to=2026-12-10");
    const card = await screen.findByRole("region", { name: "Smartsheet 시트별 활동 (상위 10)" });
    const bar = within(card).getByRole("button", { name: /시트 가/ });

    bar.focus();
    await userEvent.keyboard("{Enter}");

    const panel = await screen.findByRole("dialog");
    expect(panel).toHaveAccessibleName("시트 가");
    expect(requests).toEqual([{ id: "s:1", from: "2026-12-01", to: "2026-12-10" }]);
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(bar).toHaveFocus();
  });

  it("shows 다시 시도 after a failure and recovers with it [A4-8]", async () => {
    serveDashboard();
    let calls = 0;
    const requests = serveUnit((request) => {
      calls += 1;
      return calls === 1 ? null : unitOf(request.id, request.from, request.to);
    });
    renderApp(PATH);
    const panel = await openFromKeyboard(await jiraRow());
    const alert = await within(panel).findByRole("alert");
    expect(alert).toHaveTextContent("참여자를 불러오지 못했습니다");

    await userEvent.click(within(alert).getByRole("button", { name: "다시 시도" }));

    await waitFor(() => expect(panel).toHaveTextContent("참여자4명"));
    expect(within(panel).queryByRole("alert")).not.toBeInTheDocument();
    expect(requests).toHaveLength(2);
  });

  it("slides and fades by default", async () => {
    serveDashboard();
    serveUnit();
    renderApp(PATH);
    const panel = await openFromKeyboard(await jiraRow());
    expect(panel.className).toMatch(/animate-\[panel-in/);
    expect(backdrop().className).toMatch(/animate-\[backdrop-in/);
  });

  it("has no motion when the system asks for reduced motion [A4-8]", async () => {
    serveDashboard();
    serveUnit();
    renderApp(PATH, 1440, { reducedMotion: true });
    const panel = await openFromKeyboard(await jiraRow());
    expect(panel.className).not.toMatch(/animate|transition/);
    expect(backdrop().className).not.toMatch(/animate|transition/);

    await userEvent.keyboard("{Escape}");

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("keeps the unit in the cache until 새로고침 clears it", async () => {
    const dashboards = serveDashboard();
    const requests = serveUnit();
    renderApp(PATH);
    const row = await jiraRow();
    await openFromKeyboard(row);
    await waitFor(() => expect(requests).toHaveLength(1));
    await waitFor(() => expect(dashboards).toHaveLength(2));
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await openFromKeyboard(row);
    expect(requests).toHaveLength(1);
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    await userEvent.click(screen.getByRole("button", { name: "새로고침" }));
    await waitFor(() => expect(dashboards).toHaveLength(3));
    await waitFor(() => expect(screen.getByRole("button", { name: "새로고침" })).toBeEnabled());

    await openFromKeyboard(await jiraRow());
    await waitFor(() => expect(requests).toHaveLength(2));
  });

  it("closes when the period changes [A4-8]", async () => {
    serveDashboard();
    serveUnit();
    const router = renderApp(PATH);
    await openFromKeyboard(await jiraRow());

    await act(async () => {
      await router.navigate("/?from=2026-12-02&to=2026-12-10");
    });

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });
});
