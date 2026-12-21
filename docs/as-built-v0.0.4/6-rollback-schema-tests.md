# 6. 되돌린 것 · 스키마 · 시험 (v0.0.4 as-built)

기준: HEAD `3ef6988`, 앱 코드 = `45ca81e`(운영 zip `jira-smst-dashboard-v0.0.4-server.zip`). 이 장은 기획 세션 0c 의 요청 1 ~ 5 를 한자리에 모은다.

## 6.1 45ca81e 뒤에 들어갔다가 되돌린 것

검증(2026-12-21) 중 · 뒤에 들어간 앱 코드는 모두 빠졌다(단계 15 `e64e48b`, 단계 16 `3ef6988`).

| 커밋 | 무엇 | 적은 기획 문서 자리 |
|---|---|---|
| `ef089bd` | 개요 줄이 여러 칸이 되는 폭을 `lg:`(1024px) 에서 `min-[1101px]:` 로 | f5 끝 기준 2차-2(배치), verify.md A3-2 · A5-31, bridge 13-5(1100px 아래 줄 1) |
| `76eb380` | 1101px 아래 개요 그리드에 `grid-cols-1`(375px 가로 넘침 고침) | verify.md A4-20 |
| `b0d99f5` | 서버: dashboard 최상위 `total` · `idle_bins`(TV 와 같은 함수), `reclaimed_months` 새 정의(빠진 날 직전 30일 활동 0 인 계정만, 기록이 못 덮는 달 null), TV 이름 가림 정규식 넓힘 | bridge 13-1, f4 규칙 24, f7 규칙 8, concept.md 불변 조건 4, verify.md 「정의 (확정)」 I12 · I15 · I18 · I22 |
| `85cdede` | 화면: 개요 합계 1인당 · 미사용 구간을 서버 `total` · `idle_bins` 로(`overviewMath.ts` 두 계산 없앰) | bridge 13-1, f5 대조표 23 · 29, concept.md 불변 조건 4, verify.md A4-2 · I24 |
| `d8511e5` | 2×2 칸 → 사람별 `cell=both-idle · jira-only · smartsheet-only · both-used` + 칩, 칸 이름표 `keep-all` | bridge 13-2, f5 대조표 24 · 끝 기준 2차, verify.md A8-5 · I21 |
| `7a51224` | 사람별 `tool=j` 미사용 머리 「미사용 n명 · 계정 k」 | bridge 13-3, f5 끝 기준 「사람별 도구」, verify.md I23 |
| `606c702` | TV 합본 개인별 숫자 3열 격자, 축 이름 「90일+」 | bridge 13-4, f7 규칙 14 · 15 |
| `c89cc6d` | 개요 일별 x축 마지막 날(오늘) 표시, 회수 카드 숫자 색을 색 조각으로 | bridge 13-4, f7 끝 기준, f5 대조표 26 |
| `fa5770e` · `719142b` | 운영용 `seed_synthetic` · `check_integrity` 명령, 설정 `SEED_SYNTHETIC_ALLOWED` | verify.md D(운영 읽기 검사), run.md 14절. 단계 16 에서 명령 · 설정을 빼고 검사 코드는 `backend/usage/tests/integrity.py`(시험 전용)로 옮김 |

남긴 것(시험 · 문서만): 검증 시험(`test_integrity.py` · `integrity.test.tsx` · `specText.test.ts` 등), 합성 벌 `usage/tests/synthetic.py`, 화면 픽스처, `docs/verify-v0.0.4.md`. `THIRD_PARTY_NOTICES.md` 의 zrender 줄은 `45ca81e` 에 이미 있었다(`bccc191` 은 그것을 보는 시험만 더함).

## 6.2 API 응답에서 v0.0.4 문서와 다른 칸

| 칸 | 45ca81e(지금) | 문서(후속 13-1 반영본) |
|---|---|---|
| dashboard `total` | 없음. 화면이 도구별 값을 더해 1인당을 계산 | 최상위 `total`(두 도구 합, 1인당 포함) |
| dashboard `idle_bins` | 없음. 화면이 `persons` 로 미사용 구간을 셈 | 최상위 `idle_bins`(TV 와 같은 함수) |
| tv `reclaimed_months` | 그 달 `account_event` removed 줄 수(활동 조건 없음, null 달 없음, `services/tv.py:month_series`) | 빠진 날 직전 30일 활동 0 인 계정만, 기록이 못 덮는 달 null |
| 2×2 cell 필터 | 사람별 화면에 `cell=` 파라미터 없음. 칸은 상태 `f=`(예 `f=used`) · `tool=`(j · s) 필터로 엶(`CrossCard.tsx`) | `cell=` 네 값 |
| TV 이름 가림 | `45ca81e` 정규식(넓히기 전) | 넓힌 정규식 |

칸별 전체 목록은 [2-api.md](2-api.md).

## 6.3 스키마 · 마이그레이션

`45ca81e` 와 HEAD 사이에 모델 · 마이그레이션 변경은 없다(diff 0줄). 마이그레이션은 4개:

| 번호 | 커밋 · 날짜 | 바뀐 것 |
|---|---|---|
| 0001 | v0.0.2 | 표 12개 처음 만듦 |
| 0002 | `17ce918` 2026-12-18 | `collect_run.fill_day` 열 추가, `kind` 선택지 · 제약 `ck_collect_run_kind` 바꿈(Jira 하루씩 채우기) |
| 0003 | `0c70d02` 2026-12-18 | 표 `collect_request` 새로(관리자가 전체 수집 다시 요청), 색인 `ix_collect_request_tool_at`, 제약 `ck_collect_request_tool` |
| 0004 | `10bd44f` 2026-12-20 | `account_event.kind` 선택지에 `changed`(수정) 추가, 제약 `ck_account_event_kind` = removed · added · changed. 되돌리면 changed 줄을 지우고 경고 로그 |

표와 열(감사 칸 포함, `backend/usage/models/`):

| 표 | 열 |
|---|---|
| `activity` | tool · user_key · unit_id · item_id · day |
| `account_day` | day · tool · user_key |
| `account_event` | day · tool · user_key · kind(removed · added · changed) · prev_day · reason · changed_at |
| `collect_run` | kind · tool · started_at · finished_at · status · api_calls · error · fill_day |
| `collect_request` | tool · requested_at · requested_by · run |
| `jira_user` | account_id · display_name · email · account_type · active · assignable · is_deleted |
| `jira_project` | id · key · name · issue_total · last_issue_update_at · is_deleted |
| `jira_issue` | id · project · assignee · reporter · updated_at · created_at · status_category · status_changed_at · is_deleted |
| `ss_user` | email · name · seat_type · status · last_login_at · seat_changed_at · is_deleted |
| `ss_workspace` | id · name · is_deleted |
| `ss_sheet` | id · workspace · name · is_deleted |
| `ss_row` | id · sheet · modifier · creator · modified_at · created_at · status · is_risk · risk_title · risk_status · risk_note · assignees · risk_assignee · is_deleted |

## 6.4 화면에서 문서와 다른 동작

자세한 것은 [3-screens-web.md](3-screens-web.md) · [5-known-limits.md](5-known-limits.md). 요약: 개요 줄이 1024px(`lg:`)부터 여러 칸(문서는 1101px), 1024px 아래 375px 에서 가로 넘침, 2×2 칸 수 ≠ 사람별 줄 수, 합계 1인당 · 미사용 구간을 화면이 계산, 일별 x축 끝 날짜 표시 · 회수 숫자 색 · TV 합본 3열 격자 없음.

## 6.5 시험

HEAD `3ef6988` 에서 백엔드 838 통과 · 실패 0, 화면 380 중 379 통과 · 실패 1. 운영 zip 을 따로 풀어 그 안의 시험만 돌리면(검증 때 더한 시험이 없는 판) 화면 354 통과 · lint · build 통과, 백엔드 833 중 832 통과 · 오류 1. 오류는 `core.tests.test_frame_settings` 의 저장소 검사 시험이 `git ls-files` 를 부르는데 zip 폴더에는 `.git` 이 없어서 난 환경 오류다(저장소에서는 통과).

실패 1건: `frontend/src/pages/OverviewPage.test.tsx` 「fills the width with 24px sides and stacks rows below 1101px [f5-2차-2 A5-31]」. `ef089bd` 와 함께 쓴 시험이라 개요 줄 클래스가 `min-[1101px]:grid-cols-…` 이고 `lg:` 가 없기를 기대한다. 지금 코드(`45ca81e`)는 `lg:` 를 써서 실패한다. 고치지 않는다(사용자 「테스트만」).
