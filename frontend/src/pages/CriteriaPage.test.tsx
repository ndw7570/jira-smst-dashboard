import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderApp } from "../test/renderApp";

const EXPECTED: [string, string][] = [
  ["활동", "기간 내 본인이 티켓 · 행을 만들거나 고친 것(댓글 · 상태 변경 포함). 티켓 · 행 1개 = 1건"],
  [
    "Jira 활동",
    "본인이 등록했거나 직접 수정 · 댓글 · 상태 변경한 티켓. 담당만 된 티켓은 제외. 수정 · 댓글은 다음 날 반영",
  ],
  [
    "Smartsheet 활동",
    "본인이 작성했거나 마지막으로 수정한 행(30일 수정 행 보고서 범위). 행 댓글 반영 여부는 실제 대조 뒤 이 줄에 적는다",
  ],
  ["사용 / 미사용", "기간 내 활동 1건 이상 / 0건. 로그인만 한 경우 미사용"],
  ["조회 기간", "최근 7일, 최근 30일(오늘 포함), 또는 시작일 ~ 종료일 선택(최대 365일)"],
  ["단계 비교", "스페이스 : 워크스페이스, 프로젝트 : 시트, 티켓 : 행. Jira 스페이스와 프로젝트는 같은 단위"],
  [
    "계정",
    "Jira: 배정 가능 사용자(앱 계정 · 비활성 제외) / Smartsheet: 플랜 유료 좌석(초대 수락 전 포함, 비활성 · 초대 거절 제외)",
  ],
  ["목록 밖 활동", "계정 목록에 없는 사람의 활동. 활동 건수에만 포함"],
  ["직전 기간", "조회 기간 바로 앞, 같은 길이"],
  ["회수 대상", "직전 기간 마지막 날 있던 계정 중 직전 기간 미사용"],
  ["회수", "회수 대상 중 현재 목록에 없는 계정(비활성 · 삭제 · 무료 전환)"],
  ["신규", "직전 기간 마지막 날 없고 현재 있는 계정"],
  ["남은 대상", "조회 기간 미사용 계정"],
  [
    "회수일 · 사유",
    "매일 저장한 계정 목록에서 빠진 날과 그때 상태. 수집이 멈춘 날이 있으면 「~ 사이」. Smartsheet 좌석 변경은 정확한 시각",
  ],
  ["트리맵", "크기: 활동 티켓 · 행 수 / 색: 최근 활동 시점"],
  ["수집", "티켓 · 행 20초마다. 계정 목록 · Jira 수정 · 댓글 활동은 매일 1회(전날분까지)"],
  ["데이터 처리", "서버가 수집해 DB 에 저장하고 화면은 DB 를 읽습니다. 브라우저에는 보관하지 않습니다"],
];

describe("criteria page #15", () => {
  it("shows all 17 rows verbatim as a definition list", async () => {
    renderApp("/criteria");
    const heading = await screen.findByRole("heading", { name: "판단 기준" });
    expect(heading).toBeInTheDocument();
    expect(EXPECTED).toHaveLength(17);
    const terms = screen.getAllByRole("term");
    const definitions = screen.getAllByRole("definition");
    expect(terms).toHaveLength(17);
    EXPECTED.forEach(([term, text], index) => {
      expect(terms[index]).toHaveTextContent(term);
      expect(definitions[index].textContent).toBe(text);
    });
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
