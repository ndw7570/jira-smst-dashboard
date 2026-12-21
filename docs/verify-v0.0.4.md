# v0.0.4 검증 보고 (2026-12-21)

**지금 상태: 롤백(`45ca81e` 앱 코드, 시험만).** 맨 아래 「롤백」 절이 최신이다. 그 아래 판정은 되돌리기 전 기록.

통과 142 · 실패 0 · 못 함 0 (A 118/118, B 24/24), 커밋 `85cdede`, 백엔드 시험 855 · 화면 시험 393 (후속 13-1 ~ 13-6 뒤 다시 판정. 첫 판정은 통과 137 · 실패 5, 커밋 `76eb380`)

- 요청: 기획 `plan/specs/v0.0.4-TV대시보드/verify.md`(bridge.md 단계 12). 시작 커밋 `45ca81e`.
- 데이터: 합성만. 작은 벌 = f4 기준표 데이터, 큰 벌 = `backend/usage/tests/synthetic.py`(고정 seed). 운영 DB · 로컬 `p021` DB 는 쓰지 않았다.
- 브라우저: `HEAD` 를 내보내 따로 띄운 합성 스택(`p021-verify`)에서 headless Chrome. 스크린샷은 `C:\tmp\p021-verify\shots\`(저장소 밖).
- 다시 돌리기: 백엔드 `manage.py test usage.tests.test_integrity`, 화면 `npx vitest --run -t "<번호>"`(시험 이름에 `A3` = `f5-2차-n`, 그 밖 `A2-n` · `A4-n` · `A5-n` · `I20` ~ `I23`), 운영 읽기 검사 `manage.py check_integrity --from --to`(D, [run.md](run.md) 14절).
- 줄 수: 문서를 세면 A1 19(첫 줄을 ① ~ ⑤ · Smartsheet 로 나눔) · A2 14 · A4 21 줄이다. verify.md 의 17 · 15 · 22 와 다르다(물음 12).

## 결과

| 번호 | 항목 | 결과 | 증거 | 비고 |
|---|---|---|---|---|
| A1-1 ~ 6 | f4 기준표 ① ~ ⑤ · Smartsheet 표 | 통과 | `JiraTableTests` · `JiraReclaimTableTests` · `JiraShortHistoryTests` · `SmartsheetTableTests` · `SmartsheetReclaimTableTests` | |
| A1-7 | 경계 S · S−1 · 하루 기간 | 통과 | `test_activity_on_start_day_is_used` · `test_activity_day_before_start_is_unused` · `test_single_day_period` | |
| A1-8 | 400 `INVALID_PERIOD` · 기본 30일 | 통과 | `PeriodParamTest` | |
| A1-9 | reclaimed · new = 목록 길이 | 통과 | `reclaim_of` 단언 · I8 · I18 | |
| A1-10 | note 1 ~ 5 | 통과 | `test_note_1…` · `test_note_2…` · case 1 · 3 · 5 | |
| A1-11 | 트리 합 · quiet · 스페이스 = 프로젝트 | 통과 | `test_tree_sums_and_order` · I3 · I4 · I7 | |
| A1-12 | 두 스페이스 티켓은 늦은 쪽 | 통과 | `test_item_counted_in_latest_unit` · 큰 벌 10건 | |
| A1-13 | 사람 합치기 | 통과 | `test_same_email_across_tools_is_one_person` · `test_two_accounts_of_one_tool_merge` · I10 | |
| A1-14 | 쿼리 수 고정 · 2초 안 | 통과 | `QueryCountTests` · `DashboardScaleTest` · `BigSetIntegrityTest.test_a1_14_dashboard_under_two_seconds_on_big_set` | 큰 벌 30일 · 365일 |
| A1-15 | 도구 오류 null · 401/403/200 · 토큰 없음 | 통과 | `test_jira_error_nulls_jira_parts` 외 3 | |
| A1-16 | 참여자 API | 통과 | `test_unit_api` 6 | |
| A1-17 | 하루 활동 API | 통과 | `test_day_api` 4 | |
| A1-18 | 활동 없는 단위 마지막 날 · 사람 | 통과 | `UnitLastActivityTest` | |
| A1-19 | v0.0.1 잔재 0 | 통과 | `V001LeftoversTest.test_a1_19_v001_leftovers_gone` | |
| A2-1 | 네 해상도 16:9 · 넘침 · 겹침 · 글자 중간 끊김 없음 · `?fit=fill` | 통과 | `[A2-1]` 시험 · `a2-tv-board{1..6}-{1920x1080,3840x2160,1280x720,2560x1080}.png` · `r2-tv-all-*.png` · `r2-tv-board2-1920x1080.png` | 첫 판정 실패(보드 2 말줄임). 기획 답 8: 한 줄 + 말줄임이 정의, 끝 기준을 좁힘 |
| A2-2 | `@` 없음 · 이름 가림 · 「원」 없음 | 통과 | `TvMaskingTest` · I15 | 물음 6 |
| A2-3 | 30초 순환 · 스페이스 · `?board=3` | 통과 | `[A2-3]` 3 · A8-14 | |
| A2-4 | 60초 「데이터 멈춤」 · 회복 | 통과 | `[A2-4]` | |
| A2-5 | 28px 미만 없음 · 48px 여백 | 통과 | `[A2-5]` · 브라우저 탐침 | 단축키 줄이 안전 영역을 1 디자인px 넘음 |
| A2-6 | 보드 3 1 · 1 · 1 | 통과 | `test_board_criterion_counts_are_one_one_one` · `[A2-6]` | |
| A2-7 | 금액 꺼짐 · 켜짐 · 폭포 합 | 통과 | `TvMoneyTest` 3 · `[A2-7]` 3 | |
| A2-8 | 합본 여섯 칸 · A 키 · 숫자 같음 | 통과 | `[A2-8]` 2 · A8-15 | |
| A2-9 | TV 꺼짐 404 · 단추 없음 · 역마이그레이션 · 롤백 문서 | 통과 | `test_disabled_is_404_without_data` · `test_backward_deletes_changed_and_restores_check` · `[A2-9]` 2 · run.md 13절 | |
| A2-10 | 일반 모드 v0.0.3 끝 기준 그대로 | 통과 | A1 · A4 · A5 · A7 | A4-2 는 물음 1 |
| A2-11 | 가림 정규식 · `HO***` · 「이름 없음」 | 통과 | `MaskTest` 2 | 물음 5 |
| A2-12 | since 날짜 · 90일+ = history_from + 90 | 통과 | `TvSinceTest` 5 · `[A2-12]` 2 | 물음 10 |
| A2-13 | reclaim_total null → 「-」 · 설명줄 · 합본 숫자 안 겹침 | 통과 | `[A2-13]` 3 · `a2-tv-all-1920x1080.png` | |
| A2-14 | 합본 숫자 셋 · 「웹 화면」 · 「맡은 프로젝트」 없음 | 통과 | `[A2-14]` 5 · `test_person_rows_are_whitelisted` · `a8-16-web-from-tv.png` | |
| A3-1 | 트리맵 · 경로 · 타일 없음 | 통과 | `[f5-2차-1]` 2 | |
| A3-2 | 1920 가득 · 24px · 1366 세 칸 · 1024 한 칸 | 통과 | `[f5-2차-2]` · `a3-overview-light-{1920,1366,1024}.png` · `a3-overview-dark-1920.png` | 처음 실패 → `ef089bd` |
| A3-3 | 2×2 숫자 · 「사람 10명」 · `f=idle` | 통과 | `[f5-2차-3]` | |
| A3-4 | 80% 지점 · 분포 합 · 요일 합 | 통과 | `[f5-2차-4]` | |
| A3-5 | 막대 1위 100% · 띠 · Enter · 5줄 + 전체 보기 | 통과 | `[f5-2차-5]` 3 | |
| A3-6 | null → 「-」 + note · 「n → m」 | 통과 | `[f5-2차-6]` 2 | |
| A3-7 | 카드 넷 두 값 · 일별 카드 | 통과 | `[f5-2차-7]` 5 | |
| A3-8 | 직전 요청 1번 · 증감 · 실패 「-」 | 통과 | `[f5-2차-8]` 2 | |
| A3-9 | 그림 글자 텍스트 토큰 색 · PDF | 통과 | `[f5-2차-9]` 2 | 물음 9 |
| A4-1 | 대조표 있음 · 없애는 것 없음 | 통과 | A5 · `specText [A4-1]` | |
| A4-2 | 판정 · 집계 코드 0건(불변 조건 4 허용 목록 밖) | 통과 | I24 | 첫 판정 실패. 합계 1인당 · 미사용 구간을 서버 `total` · `idle_bins` 로(`b0d99f5` · `85cdede`), 80% 지점은 허용(P2) |
| A4-3 | chart.js · .module.css · 금지 문구 0건 | 통과 | `specText [A4-3]` | |
| A4-4 ~ 19 | 기간 · 회수 표 · 5줄 · 참여자 패널 · 사람별 · 초점 · 하루 활동 · 활동 없는 단위 · 리스크 · 프로젝트별 · 문구 · 이력 부족 · 로그인 · 폴링 · 수집 단추 | 통과 | 시험 이름 `[A4-4]` ~ `[A4-19]` | A4-6 트리맵 줄은 v0.0.4 2차로 대체(A3-1 · A3-5) |
| A4-20 | 1440 · 1024 · 375 가로 넘침 없음 · 키보드 · 색 없이 | 통과 | 375 개요 scrollWidth 586 → 360(창 375) · `[A4-20]` · A4-8 · A5-9 | 처음 실패 → `76eb380` |
| A4-21 | THIRD_PARTY_NOTICES | 통과 | `specText [A4-21]` | 물음 13 |
| A5-1 ~ 31 | 화면 대조표 | 통과(31 있음) | 시험 이름 `[A5-n]` · describe `#n` | 1 · 3 → 23, 2 → 26, 4 → 27 대체. 31 은 `ef089bd` 뒤 |
| A6-1 ~ 6 | f3 account_event · 목록에서 빠진 계정 · 403 회차 · account_day · 규칙 8 · 9 | 통과 | `WriteDayTests` · `test_unlisted_user_cleared` · `test_plan_403_no_account_day` · 규칙 8 시험 4 · 규칙 9 시험 2 | |
| A7 | 기존 시험 전부 | 통과 | 백엔드 833 → 855(58 모듈, 모듈마다 실행, `C:\tmp\p021-verify\after2.txt` · `after3.txt`) · 화면 354 → 393 · lint · build · `rules/check.py` 0 · makemigrations 변경 없음 | |
| A8-1 ~ 4 | 로그인 · 30일 · 7일 · 과거 기간 · 숫자 카드 비교 줄 | 통과 | `a8-01` ~ `a8-03b` | 달력에서 날짜 고르기 대신 URL 로 과거 기간을 열었다 |
| A8-5 | 2×2 칸 누르기 | 통과 | 합성 스택 `/people?cell=…` 줄 수 9 · 78 · 20 · 20 = 칸 수 | 첫 판정 실패. `cell=` 필터 + 칩 `d8511e5` |
| A8-6 ~ 17 | 사람별 필터 URL · 막대 · 참여자 패널 · 일별 · 하루 활동 · 회수 상세 · PDF · TV 단추 · 순환 · `?view=all` · 웹 화면 · 로그아웃 | 통과 | `a8-06` ~ `a8-17` · `shots\pdf\` | 막대 값 = 하루 패널 건수 대조와 PDF 내용은 눈으로 안 봄. 콘솔 오류 0 |
| I1 ~ I11 | dashboard 응답 안 | 통과 | `SmallSetIntegrityTest` · `BigSetIntegrityTest.test_invariants_hold_on_big_set_four_periods` | 큰 벌 한 번에 I4 3,260 · I9 2,335 건 확인. I10 합쳐진 사람 Jira 2 · Smartsheet 1 |
| I12 | 단위 API ↔ 트리 | 통과 | 같은 시험(679) | Σcount ≥ items 는 outsiders 0 노드만 → 물음 4 |
| I13 · I14 | 워크스페이스 = 시트 합 · 하루 API ↔ daily | 통과 | 같은 시험(156 · 408) | |
| I15 | TV ↔ dashboard | 통과 | 같은 시험(51) | 정의 D1 |
| I16 ~ I19 | account_day · account_event · null 규칙 · activity | 통과 | 같은 시험 · 합성 스택 `check_integrity` 19/19 | 정의 D2 · D3. 표에 없는 item 0줄 |
| I20 | 숫자 카드 · 비교 줄 · 증감 | 통과 | `integrity.test.tsx` I20 | 160 · 86% · 2,817 · 20건 |
| I21 | 2×2 칸 수 = `cell=` 로 연 사람별 줄 수 | 통과 | `integrity.test.tsx` I21 ×5 · 합성 스택 브라우저 | 첫 판정 실패(줄 118 · 98 · 40 · 19). `d8511e5` |
| I22 | 회수 · 분포 · 요일 · 집중도 · 막대 · 띠 | 통과 | `integrity.test.tsx` I22 ×6 | |
| I23 | 사람별 미사용 줄 · 프로젝트별 행 수 | 통과 | `integrity.test.tsx` I23 ×2 | 미사용 줄 15 · jira.unused 17, 차이 2 = 합쳐진 사람 → 머리 「미사용 15명 · 계정 17」(`7a51224`) |
| I24 | 화면이 새 지표를 만들지 않음 | 통과 | 개요 · TV 계산 자리 목록(아래) | 첫 판정 실패(서버로 옮길 것 3곳). 둘은 서버로, 80% 지점은 허용 |

### I24 목록

허용 22곳: 합계 Σ(`overviewMath.ts` 25-32 · 109-115 · `tv/parts.tsx` 47-71 · `UsageBoard.tsx` 14), 퍼센트 반올림(`overviewMath.ts` 34 · `KpiCompare.tsx` 17-18 · `LevelTable.tsx` 46), 증감(정의 P1), 필터 + 길이(2×2 세기 `overviewMath.ts` 49-57), 정렬, 막대 · 띠 길이 비율, 큰 쪽 고르기, 폭포 누적 위치.

서버로 옮길 것 3곳(첫 판정, 후속에서 1 · 3 은 서버 `total.per_person` · `idle_bins` 로 옮기고 `overviewMath.ts` 에서 지움, 2 는 허용):
- `overviewMath.ts` 28 · 35: 두 도구 합 1인당. TV 는 서버 값 `total.per_person` 을 쓴다.
- `overviewMath.ts` 65-77: 집중도 80% 지점(급하지 않음).
- `overviewMath.ts` 91-105: 미사용 기간 구간. TV 서버 `idle_bins` 와 같은 정의를 두 곳에 둔다.

## 실패와 고침

- A3-2 · A5-31: 개요 줄이 Tailwind `lg:`(1024px)부터 여러 칸이 되어, 1024 ~ 1100px 에서도 칸이 나뉘었다. `min-[1101px]:` 로 고침 → `ef089bd`.
- A4-20: 1101px 아래에서 그리드에 열 정의가 없어 자동 트랙이 표의 최소 폭만큼 늘었다(375px 에서 586px). 한 칸 트랙(`grid-cols-1`)으로 고침 → `76eb380`. 합성 스택에서 375 · 1024 · 1440 모두 넘침이 없음을 확인했다.
- A2-1 · A4-2 · A8-5 · I21 · I24: 기획끼리 어긋나 코드를 고치지 않았다. 아래 물음 1 · 2 · 8.
- 검사 코드:
  - `fa5770e`: 합성 데이터 · `seed_synthetic`
  - `719142b`: 불변식 · `check_integrity` · run.md 14절
  - `f715843`: A1-19
  - `ad5d5e5`: 시험 이름 번호 · 문구 검색 시험
  - `dd5aebc`: 화면 픽스처
  - `ee65a07`: I20 ~ I23
- 새 설정 `SEED_SYNTHETIC_ALLOWED`(기본 False)를 `config/settings.py` · `.env.example` 에 넣었다. `seed_synthetic` 이 운영 설정에서 거부하는 데 쓴다.

## 기획에 묻는 것

1. **화면 계산** (A4-2 · I24)
   - v0.0.3 끝 기준과 불변 조건 4 는 「화면은 필터 · 검색 · 정렬 · 퍼센트 반올림 · 색 구간만」 이라고 한다.
   - v0.0.4 2차 대조표 23 · 24 · 28 · 29 · 30 과 「서버 변경 없음」 은 화면에 새 계산을 시킨다.
   - 추천: 두 도구 합 1인당(23)과 미사용 구간(29)은 서버로 옮겨 TV 와 같은 함수를 쓴다. 2×2(24)와 80% 지점(30)은 허용 목록에 넣는다.
2. **2×2 칸 ↔ 사람별 필터** (I21 · A8-5)
   - f5 #24 의 링크와 f5 #9 의 필터 정의로는 칸 수와 줄 수가 같을 수 없다. 「두 도구」 필터는 어느 한 도구라도 그 상태면 세고, `tool=j` 는 그 도구만 본다.
   - (가) 칸 전용 필터를 만든다.
   - (나) I21 을 「칸을 누르면 그 칸의 사람을 포함하는 필터가 열린다」 로 바꾼다.
   - 지금 시험은 현재 동작을 고정해 두었다.
3. **합치기 차이 설명** (I23)
   - 같은 도구 계정이 둘인 사람을 한 사람으로 합쳐서, 사람별 Jira 미사용 줄(15)과 카드 미사용 수(17)가 다르다.
   - 화면에 설명이 필요한가?
   - f5 끝 기준 「미사용 개수 = 개요 Jira 카드 미사용 수」 는 합치기가 있으면 성립하지 않는다.
4. **I12 「Σ persons.count ≥ items」** 는 목록 밖 참여자가 있으면 거짓이다. 큰 벌에서 노드 5개가 그렇다. 「outsiders = 0 이면」 으로 고칠까?
5. **TV 이름 가림 정규식** (f7 끝 기준)
   - 규칙 13 의 예외는 대소문자 없는 글자 + ○○(한자 · 가나) 꼴을 내는데, 정규식이 이를 받지 않는다.
   - 운영에 그런 이름이 있으면 `check_integrity` I15 가 실패로 찍는다. 정규식에 넣을까?
6. f7 규칙 1 · 끝 기준은 「`?mode=tv` 응답」 이라고 하는데, 규칙 3 · 4 와 구현은 `GET /api/usage/tv/` 를 쓴다.
7. **보드 6 「회수」 두 정의**
   - 「월별 회수」 는 빠진 계정을 모두 센다.
   - 큰 숫자 「회수」 는 회수 대상 가운데 빠진 사람만 센다.
   - 같은 말에 다른 수가 나온다. 정의를 맞출지, 이름을 나눌지?
8. **TV 긴 단위 이름**: 보드 2 에서 말줄임으로 잘린다. f7 「잘린 글자 없음」 에 걸린다. 줄바꿈을 허용할까, 말줄임을 정의로 둘까?
9. 대조표 26 「신규(파랑)」 글자 ↔ 2차 「글자는 텍스트 토큰 색만」(디자인 판단, a9 전달은 e4 가).
10. f7 2차 「「-」 가 없다」 ↔ 3차 규칙 14 큰 숫자 칸 「-」. 2차 줄을 「그림 칸」 으로 좁힐까?
11. 「1100px 아래 줄마다 한 칸」 ↔ overview.html 줄 1 두 칸(코드는 목업을 따른다).
12. verify.md 줄 수(A1 17 · A2 15 · A4 22) ↔ 문서 글머리(19 · 14 · 21).
13. zrender(ECharts 의존)가 BSD-3-Clause 라 「MIT · Apache-2.0 만」 밖이다. GPL 은 아니다. 예외로 둘까?
14. 어색한 자리(브라우저)
    - 개요 2×2 에서 1366 · 1440 폭일 때 「없/음」 · 「검/토」 처럼 글자 중간에서 줄이 바뀐다.
    - 합본 개인별 현황의 큰 숫자 118 · 9 · 4 가 붙어 보이고, 「미사용」 이름표가 어긋난다.
    - 합본 미사용 기간 축 글자가 「90+」 다(문구 규칙은 「90일+」).
    - 일별 활동 x축 끝이 개요 12/20 · TV 12/21 로 다르다(확인 안 함).

## 정의 제안

- P1 허용 계산에 「증감 = 같은 칸 두 응답 값의 차」 를 넣는다. 한쪽이 없으면 「-」, 0 이면 「직전과 같음」.
- P2 80% 지점 = 활동 0 인 사람을 빼고, 내림차순으로 누적해 「누적 × 5 ≥ 총합 × 4」 가 처음 되는 순번. 총합이 0 이면 「해당 데이터 없음」.
- P3 미사용 기간 구간
  - 미사용 = 두 도구 모두 used ≠ true 인 사람.
  - 일수 = 오늘 − 두 도구 중 늦은 last.
  - 구간 0 ~ 30 · 31 ~ 60 · 61 ~ 90 · 91+.
  - last 가 없거나 history_from 보다 앞이면 「기록 전」.
- P4 2×2 는 `used === true` 로만 나눈다. 계정이 없으면 미사용 쪽.
- D1 `reclaimed_months[m]` = 그 도구 `account_event(removed)` 가운데 day 가 그달 안인 줄 수(이번 달은 오늘까지). 검사하는 관계는 둘이다.
  - 매달 값 = DB 의 removed 줄 수.
  - 최근 30일 `reclaim.reclaimed` ≤ (비교일, E] 구간의 removed 줄 수.
- D2 I18 은 응답에 user_key 가 없어 사람 단위로 대조하지 못한다. 그래서 「비교일부터 E 까지 매일 저장했거나, E 의 목록이 저장분이면 null 0명」 으로 판정한다. null 은 E = 오늘이고 오늘 저장분이 아직 없을 때만 허용한다.
- D3 I16 은 오늘 저장분과 `account_list` 가 다르면 실패로 치지 않고 수만 적는다.
- D4 I22 「n → m」 은 카드에 합계 줄이 없다. 그래서 도구별 줄(target → unused)의 합 = `reclaim_total.target` → Σunused 로 판정한다.

## 후속 (13-1 ~ 13-6, 2026-12-21)

기획 답(bridge.md 「v0.0.4 검증 후속」 · verify.md 「정의 (확정)」)대로 고친 뒤 다시 판정했다.

- 13-1 `b0d99f5` 서버: dashboard 최상위 `total` · `idle_bins`(TV 와 같은 함수), `reclaimed_months` 를 빠진 날 직전 30일 활동 0 인 계정만으로, 이름 가림 정규식 넓힘, 불변식 정의 확정본. 픽스처 `a1ccd4d`. 화면 `85cdede`.
- 13-2 `d8511e5` 2×2 칸 → `cell=both-idle · jira-only · smartsheet-only · both-used` + 칩, 이름표 `keep-all`.
- 13-3 `7a51224` 사람별 `tool=j` 미사용 「미사용 n명 · 계정 k」(다를 때만).
- 13-4 `606c702` TV 합본 개인별 숫자 3열 격자 · 축 「90일+」. `c89cc6d` 개요 일별 x축 마지막 날(T) 표시 · 회수 숫자 색 조각. 개요 · TV 일별 x축 끝 둘 다 오늘 확인(`r2-tv-all-1920x1080.png` · `r2-overview-1366.png`).
- 13-5 `bccc191` zrender 고지 줄은 이미 있어 A4-21 시험만 더함.
- 13-6 다시 판정: 실패 5 → 0. 합성 스택(HEAD `85cdede`)에서 375 · 1024 · 1366 · 1440 가로 넘침 없음, 2×2 칸 수 = 줄 수.

### 후속에서 기획에 묻는 것

15. `reclaimed_months` 가 null 인 달의 「MM-DD 부터」 날짜 계산이 f7 에 없다. 지금은 기록이 덮는 첫 달 1일. `since` 는 두 도구 공용이라 늦은 history_from 기준인데 null 판정은 도구마다 한다.
16. 미사용 구간은 이른 history_from(f4 규칙 24), TV 90일+ 날짜(`since.review`)는 늦은 history_from. 기준이 다르다.
17. `ACTIVITY_BACKFILL_DAYS` 가 30 보다 크면 활동은 덮지만 계정 변동 기록이 없는 달이 null 이 아니라 0 이 된다(기본 30 에서는 생기지 않음).
18. 미사용 일수는 과거 기간을 조회해도 오늘 기준(문서대로). 의도 확인.
19. 사람별 「미사용 n」: 두 값이 같을 때 f5 는 「미사용 n명」, 코드는 다른 칸과 맞춰 「미사용 n」. 칩 인원은 `tool=` · 검색과 무관하게 칸 전체 수.
20. 막대 이름표: f5 #29 「31~60 · 61~90」 ↔ 서버 이름표 「31~60일 · 61~90일」(서버 값을 그림). TV 합본 다섯째 막대는 「없음」, 개요 · f4 는 「기록 전」.

## 되돌림 (단계 15, 2026-12-21)

사용자 「테스트 이외에 전부 돌려줘」(bridge.md 단계 15). 커밋 `e64e48b`.

- 15-1 화면: `frontend/src` 의 시험 · 픽스처 밖 파일이 `45ca81e` 와 같다(`git diff 45ca81e -- frontend/src ':!*test*' ':!*fixtures*'` 0줄).
- 15-2 서버: `serializers/dashboard.py` · `serializers/tv.py` · `services/summary.py` · `services/tv.py` 가 `45ca81e` 와 같다(diff 0줄). 마이그레이션 0.
- 되돌린 커밋: `ef089bd` · `76eb380`(개요 틀) · `d8511e5`(2×2 cell 필터) · `7a51224`(사람별 미사용 머리) · `606c702`(TV 합본 3열) · `c89cc6d`(일별 축 · 회수 색 조각) · `b0d99f5`(total · idle_bins · reclaimed_months · 가림 정규식) · `85cdede`(개요가 서버 total · idle_bins 씀).
- 15-3 남김: `services/integrity.py` · `check_integrity` · `seed_synthetic` · `SEED_SYNTHETIC_ALLOWED` · `synthetic.py` · 이 보고서 · run.md 14 · 15절. 단 `integrity.py` 는 첫 판정 때(`76eb380`) 판으로 돌렸다. HEAD 판은 응답의 `total` · `idle_bins` 를 읽어 되돌린 서버에서 `check_integrity` 가 멈추기 때문이다.
- 15-4 시험: 시험 · 픽스처는 첫 판정 때(`76eb380`) 판으로 돌렸다. 그 픽스처는 `45ca81e` 와 같은 서버 응답으로 만든 것이다. `bccc191`(A4-21 zrender 고지 시험)은 남겼다. 백엔드 844 통과, 화면 380(379 통과 + 알려진 실패 1), lint · 틀 규칙 위반 0.

### 알려진 실패

| 번호 | 무엇 | 시험 |
|---|---|---|
| A3-2 · A5-31 | 1024 ~ 1100px 에서도 개요 줄이 여러 칸(`lg:`) | `it.fails` 로 표시, 이름에 「알려진 실패」 |
| A4-20 | 375px 개요 가로 넘침(586px) | 단위 시험 없음(브라우저 확인 항목) |
| A4-2 · I24 | 화면이 합계 1인당 · 미사용 구간을 계산 | 시험 없음(코드 읽기 판정) |
| A8-5 · I21 | 2×2 칸 수 ≠ 사람별 줄 수 | 시험은 지금 동작(줄 수가 다름)을 고정 |

첫 판정 실패는 5건이었고 지금 알려진 실패는 6건이다. A2-1 은 기획 답 8(끝 기준을 좁힘)로 통과라 실패로 돌아오지 않는다. A3-2 · A4-20 은 첫 판정 전에 고친 것(`ef089bd` · `76eb380`)을 이번에 같이 되돌려 새로 실패가 됐다. 새 서버 zip 은 만들지 않았다(사용자 결정 뒤).

## 롤백 - 시험만 (2026-12-21, 단계 15 뒤)

사용자 「저렇게 만들기 전 v0.0.4 로 롤백시키고 테스트만 하라」. 앱 코드는 운영 zip 과 같은 `45ca81e`, 고침 없음.

- `git diff 45ca81e -- frontend/src backend/usage ':!*test*' ':!*fixtures*'` 0줄. `config/settings.py` · `.env.example` 도 `45ca81e` 와 같다.
- 위 「되돌림」 절에서 더 뺀 것: `check_integrity` · `seed_synthetic` 명령, `SEED_SYNTHETIC_ALLOWED`. 불변식 검사 코드는 `usage/tests/integrity.py` 로 옮겨 시험에서만 쓴다. 두 명령의 시험 6개는 명령과 함께 지웠다.
- 시험: 백엔드 838 통과 · 실패 0. 화면 380 중 379 통과 · 실패 1.

| 실패 | 무엇 |
|---|---|
| 화면 `fills the width with 24px sides and stacks rows below 1101px [f5-2차-2 A5-31]` | 1024 ~ 1100px 에서도 개요 줄이 여러 칸(`lg:`). `45ca81e` 동작 그대로 |

시험이 지금 동작을 고정하고 있어 실패로 안 잡히지만 판정은 실패인 것: A4-20(375px 넘침) · A4-2 · I24(화면 계산) · A8-5 · I21(2×2 칸 수 ≠ 줄 수).
