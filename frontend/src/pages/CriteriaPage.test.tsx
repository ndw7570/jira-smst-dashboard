import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { serveMe, servePeopleWork, workAdmin } from "../test/fixtures/peopleWork";
import { renderApp } from "../test/renderApp";
import { operator } from "../test/server";

const EXPECTED: [string, string, string | null][] = [
  ["활동", "티켓이나 행을 만들거나 고친 것", "댓글, 상태 변경 포함. 티켓이나 행 1개 = 1건"],
  ["Jira 활동", "내가 등록하거나 고친 티켓", "담당만 된 티켓은 빠짐. 수정과 댓글은 다음 날 반영"],
  ["Smartsheet 활동", "내가 만들거나 마지막으로 고친 행", "최근 30일 안에 고친 행만"],
  ["사용 / 미사용", "활동 1건 이상 = 사용, 0건 = 미사용", "로그인만 했으면 미사용"],
  ["조회 기간", "최근 7일, 30일, 또는 직접 선택", "오늘 포함, 최대 365일"],
  ["단계 비교", "스페이스 ↔ 워크스페이스, 프로젝트 ↔ 시트, 티켓 ↔ 행", "Jira 스페이스와 프로젝트는 같은 것"],
  ["참여자", "그 스페이스나 시트에서 활동한 사람", "초대 여부와 무관. 목록 밖 사람은 수만"],
  ["프로젝트 막대", "길이 = 활동 건수, 띠 = 지금 상태 비율", null],
  [
    "계정",
    "Jira 배정 가능 사용자, Smartsheet 유료 계정",
    "Jira: 앱 계정, 비활성 빠짐. Smartsheet: 초대 수락 전 포함, 비활성과 초대 거절 빠짐",
  ],
  ["목록 밖 활동", "계정 목록에 없는 사람의 활동", "활동 건수에만 셈"],
  ["직전 기간", "조회 기간 바로 앞, 같은 길이", null],
  ["회수 대상", "직전 기간에 안 쓴 계정", null],
  ["회수", "회수 대상 중 지금 없는 계정", "비활성, 삭제, 무료 전환"],
  ["신규", "직전 기간 끝에 없고 지금 있는 계정", null],
  ["남은 대상", "조회 기간에 안 쓴 계정", null],
  [
    "회수일과 사유",
    "계정 목록에서 빠진 날과 그때 상태",
    "수집이 멈춘 날이 있으면 「~ 사이」. Smartsheet 계정 종류 변경은 정확한 시각",
  ],
  ["수집 주기", "티켓과 행 20초마다", "계정 목록, Jira 수정과 댓글은 매일 1회(전날까지)"],
  ["데이터 보관", "서버에만 저장", "브라우저에는 저장하지 않음"],
];

describe("criteria page #15", () => {
  it("shows each term as one line with a collapsed detail, in three groups [A4-15 A5-15]", async () => {
    renderApp("/criteria");
    await screen.findByRole("heading", { name: "판단 기준" });
    expect(EXPECTED).toHaveLength(18);
    for (const group of ["사용 판단", "계정 회수", "수집"]) expect(screen.getByRole("region", { name: group })).toBeInTheDocument();
    const groups = ["사용 판단", "계정 회수", "수집"].map((group) => screen.getByRole("region", { name: group }));
    const terms = groups.flatMap((group) => within(group).getAllByRole("term"));
    const definitions = groups.flatMap((group) => within(group).getAllByRole("definition"));
    expect(terms).toHaveLength(18);
    EXPECTED.forEach(([term, line, more], index) => {
      expect(terms[index]).toHaveTextContent(term);
      expect(definitions[index]).toHaveTextContent(line);
      const details = definitions[index].querySelector("details");
      if (more === null) {
        expect(details).toBeNull();
        return;
      }
      expect(details).not.toHaveAttribute("open");
      expect(details?.querySelector("p")).toHaveTextContent(more);
    });
    expect(document.body.textContent).not.toContain("실제 대조 뒤");
    expect(screen.getByRole("main").textContent).not.toContain("좌석");
    expect(screen.getByRole("main").textContent).not.toContain("·");
  });

  it("puts the TV shortcut table with six rows first, then 계정 and 이용자 [f5 v0.0.5-1차-7, f7-52]", async () => {
    renderApp("/criteria");
    await screen.findByRole("heading", { name: "판단 기준" });
    const shortcuts = screen.getByRole("table", { name: "단축키 (TV 화면)" });
    const rows = within(shortcuts)
      .getAllByRole("row")
      .slice(1)
      .map((row) => within(row).getAllByRole("cell").map((cell) => cell.textContent));
    expect(rows).toEqual([
      ["A", "순환 ↔ 전체"],
      ["← →", "보드 넘기기"],
      ["스페이스", "멈춤과 재생"],
      ["F", "전체 화면"],
      ["W", "웹 화면"],
      ["?", "단축키 보기"],
    ]);
    const words = screen.getByRole("region", { name: "계정과 이용자" });
    expect(within(words).getAllByRole("term").map((term) => term.textContent)).toEqual(["계정", "이용자"]);
    const [account, user] = within(words).getAllByRole("definition");
    expect(account).toHaveTextContent("돈을 내고 회수하는 단위");
    expect(user).toHaveTextContent("계정을 실제로 쓰는 사람");
    const order = [shortcuts, words, screen.getByRole("region", { name: "사용 판단" })];
    order.slice(1).forEach((element, index) =>
      expect(order[index].compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy(),
    );
  });

  it("defines Jira 주의 티켓 and 기한 지난 미완료 in two lines [f5-2차-3 f5-17]", async () => {
    renderApp("/criteria");
    await screen.findByRole("heading", { name: "판단 기준" });
    const risk = screen.getByRole("region", { name: "Jira 주의 티켓" });
    expect(within(risk).getAllByRole("term").map((term) => term.textContent)).toEqual(["Jira 주의 티켓", "기한 지난 미완료"]);
    expect(screen.getByRole("main").textContent).not.toContain("Jira 리스크");
    const [line, overdue] = within(risk).getAllByRole("definition");
    expect(line).toHaveTextContent("미완료이고 기한이 지났고 우선순위가 Highest 또는 High 인 티켓, 또는 깃발 표시 티켓");
    expect(overdue).toHaveTextContent("미완료이고 기한이 지난 티켓 전부(우선순위 무관)");
  });

  it("says old projects without an audit record get the first ticket day as an estimate [v0.0.5.4]", async () => {
    renderApp("/criteria");
    await screen.findByRole("heading", { name: "판단 기준" });
    const project = screen.getByRole("region", { name: "프로젝트" });
    expect(within(project).getAllByRole("term")[0]).toHaveTextContent("프로젝트 생성일");
    expect(within(project).getAllByRole("definition")[0]).toHaveTextContent("감사 로그에 없는 옛 프로젝트는 첫 티켓 날짜로 추정");
  });

  it("defines 완료율 in the 프로젝트 group [f5-14]", async () => {
    renderApp("/criteria");
    await screen.findByRole("heading", { name: "판단 기준" });
    const project = screen.getByRole("region", { name: "프로젝트" });
    expect(within(project).getAllByRole("term").map((term) => term.textContent)).toEqual(["프로젝트 생성일", "완료율"]);
    expect(within(project).getAllByRole("definition")[1]).toHaveTextContent(
      "완료 상태 티켓(시트는 행) ÷ 전체(하위 작업 제외, 시트는 상태가 있는 행). 하루 1회, Jira 는 대략 개수",
    );
    expect(screen.getByRole("main").textContent).not.toContain("진행율");
  });

  it("shows the account change mapping table with eight reasons [f5-2차-1]", async () => {
    renderApp("/criteria");
    await screen.findByRole("heading", { name: "판단 기준" });
    const table = screen.getByRole("table", { name: "계정 변동 매핑" });
    const rows = within(table).getAllByRole("row");
    expect(within(rows[0]).getAllByRole("columnheader").map((cell) => cell.textContent)).toEqual([
      "분류",
      "이유",
      "Jira 판정",
      "Smartsheet 판정",
      "지금 계정 수",
    ]);
    expect(rows.slice(1).map((row) => within(row).getAllByRole("cell")[1].textContent)).toEqual([
      "새 계정",
      "비활성화",
      "다시 활성",
      "배정 해제",
      "초대 거절",
      "계정 종류 변경",
      "권한 변경",
      "실제 삭제",
    ]);
  });

  it("opens a detail when its line is pressed", async () => {
    renderApp("/criteria");
    await screen.findByRole("heading", { name: "판단 기준" });
    const summary = screen.getByText("내가 등록하거나 고친 티켓").closest("summary");
    await userEvent.click(summary!);
    expect(summary!.closest("details")).toHaveAttribute("open");
  });

  it("hides the period control", async () => {
    renderApp("/criteria");
    await screen.findByRole("heading", { name: "판단 기준" });
    expect(screen.queryByRole("group", { name: "조회 기간" })).not.toBeInTheDocument();
    expect(
      within(screen.getByRole("navigation", { name: "화면" })).getByRole("link", { name: "판단 기준" }),
    ).toHaveAttribute("aria-current", "page");
  });
});

describe("criteria 이용자별 프로젝트 현황 group [f8-5 f8-8 f8-11 f8-12 f8-13]", () => {
  const work = () => ({
    summary: { people_total: 0, people_active: 0, task_total: 0, done_total: 0, rate: null, overdue: 0 },
    people: [],
  });

  it("says ticket words are Jira only, Smartsheet counts activity only, defines 시트 전체 완료율 and needs no people work call", async () => {
    serveMe(workAdmin);
    const requests = servePeopleWork(work);
    renderApp("/criteria");
    const group = await screen.findByRole("region", { name: "이용자별 프로젝트 현황" });
    expect(within(group).getAllByRole("term").map((term) => term.textContent)).toEqual([
      "맡은 작업",
      "진행 단계",
      "완료율",
      "기한 지남",
      "시작일",
      "종료일",
      "Smartsheet",
      "시트 전체 완료율",
      "활동",
      "일한 사람",
      "전체 사람",
      "프로젝트",
      "완료 티켓 범위",
      "지금 미완료",
      "활동인원만",
    ]);
    const lines = within(group).getAllByRole("definition").map((line) => line.textContent ?? "");
    for (const index of [0, 1, 2, 3]) expect(lines[index].startsWith("Jira 만.")).toBe(true);
    expect(lines[4]).toContain("Start date");
    expect(lines[4]).toContain("만든 날");
    expect(lines[4]).toContain("가장 이른 날");
    expect(lines[5]).toContain("기한");
    expect(lines[5]).toContain("가장 늦은 날");
    expect(lines[6]).toContain("Smartsheet 는 시트마다 칸이 달라 활동만 셉니다");
    expect(lines[7]).toContain("이 사람 몫이 아니라 시트 전체");
    expect(lines[8]).toBe("조회 기간에 만들거나 고친 티켓과 행 수(같은 것을 여러 번 고쳐도 1건). 실제로 일한 시간이 아님");
    expect(await within(group).findByText("최근 365일 안에 완료된 것만 받습니다")).toBeInTheDocument();
    expect(lines[13]).toBe("고른 기간과 상관없이 지금 기준");
    expect(lines[14]).toBe("고른 기간에 맡은 일이나 활동이 1건 이상인 사람만 보입니다.");
    expect(screen.queryByRole("region", { name: "사람별 업무" })).not.toBeInTheDocument();
    expect(group).not.toHaveTextContent("담당자 칸 없는 시트");
    expect(group).not.toHaveTextContent("Smartsheet 기준");
    expect(group.textContent).not.toContain("·");
    expect(requests).toEqual([]);
  });

  it.each([
    ["an operator", operator],
    ["an administrator with the switch off", { ...operator, tier: "admin", people_work_enabled: false }],
  ])("is not there for %s", async (_label, me) => {
    serveMe(me);
    const requests = servePeopleWork(work);
    renderApp("/criteria");
    await screen.findByRole("region", { name: "프로젝트" });
    expect(screen.queryByRole("region", { name: "이용자별 프로젝트 현황" })).not.toBeInTheDocument();
    expect(requests).toEqual([]);
  });
});
