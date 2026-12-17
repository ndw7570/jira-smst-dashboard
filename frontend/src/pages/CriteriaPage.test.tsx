import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { CriteriaPage } from "./CriteriaPage";

function text() {
  render(<CriteriaPage />);
  return screen.getByRole("region", { name: "판단 기준" }).textContent ?? "";
}

describe("criteria page", () => {
  it("keeps the original sentences", () => {
    const all = text();
    expect(all).toContain(
      "사용률: 기간 내 활동 인원 ÷ 대상 인원 · 활성: 최근 7일 활동 있음 · 주의: 30일 내 활동은 있으나 7일 활동 없음 · 미사용: 30일 넘게 활동 없음",
    );
    expect(all).toContain("대상: 스페이스별 배정 가능 인원 합집합(앱 계정 제외) + 최근 30일 작업 참여자");
    expect(all).toContain("그래프 말풍선 담당자: 담당자(Assigned To) 지정 기준");
    expect(all).toContain("사람별 현황에서 이름 행을 누르면 스페이스 · 시트별 건수 표시");
    expect(all).toContain(
      "Smartsheet 라이선스 인원 추가 · 삭제: Smartsheet 사용 집계 갱신 주기(약 하루)에 따라 반영",
    );
  });

  it("replaces only the sentences that no longer match the server", () => {
    const all = text();
    expect(all).toContain(
      "이름: Jira 표시 이름 우선, Jira 미보유자는 Smartsheet 워크스페이스 공유 목록 이름(하루 1회 반영)",
    );
    expect(all).toContain(
      "작업 · 행은 20초마다, 인원 · 이름 · 직접 수정 보완은 하루 1회 서버가 수집해 DB 에 저장하고, 화면은 DB 를 읽습니다. 브라우저에는 보관하지 않습니다",
    );
    expect(all).toContain(
      "마지막 활동: 최근 30일 보고서(워크스페이스 3곳) 안의 행 수정 · 작성 기준, 마지막 유료 활동일은 반영하지 않음",
    );
    expect(all).toContain(
      "대상: 플랜 유료 멤버(활성)(플랜 사용자 목록을 못 받으면 워크스페이스 공유 목록과 보고서에 나온 사람)",
    );
    ["새로고침 시 즉시 반영", "커넥터", "이 PC", "마지막 유료 활동일과", "Claude"].forEach((gone) =>
      expect(all).not.toContain(gone),
    );
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});
