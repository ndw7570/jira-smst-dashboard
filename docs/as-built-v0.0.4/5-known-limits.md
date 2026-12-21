# 5. 알려진 한계 (as-built, 코드 `45ca81e` 기준)

앱 코드는 운영 zip 과 같은 `45ca81e` 이고, 아래 한계는 모두 **「고치지 않음」** 이다(사용자 결정: 되돌림 · 롤백 뒤 시험만 남김). 출처는 `docs/verify-v0.0.4.md` 의 「되돌림」 · 「롤백」 · 「기획에 묻는 것」 절이다. 고친 판은 되돌려진 커밋(`ef089bd` · `76eb380` · `d8511e5` · `b0d99f5` · `85cdede` 등)에만 있고 현재 코드에는 없다.

| 항목 | 한 줄 | 상태 |
|---|---|---|
| (a) | 개요 1024~1100px 에서도 줄이 여러 칸 | 고치지 않음 |
| (b) | 375px 에서 개요 가로 넘침 | 고치지 않음 |
| (c) | 2x2 칸 수 ≠ 사람별 줄 수 | 고치지 않음 |
| (d) | 화면 계산 둘: 두 도구 합 1인당 · 미사용 구간 | 고치지 않음 |
| (e) | 증감 과장 | 고치지 않음 |
| (f) | `since.reclaim` 날짜 | 고치지 않음 |

## (a) 개요 1024~1100px 에서도 줄이 여러 칸으로 나뉨 - 「고치지 않음」

- **보이는 모습**: 개요 화면이 1100px 이하(1024~1100px)인데도 KPI 4칸 · 3칸 줄 · 2칸 줄이 한 줄에 여러 칸으로 나뉜다. 기획 의도는 1101px 아래에서 줄마다 한 칸이다(verify 물음 11).
- **코드 이유**: 격자 클래스가 Tailwind `lg:`(1024px, `styles/tokens.ts:breakpoint.lg`)에 걸려 있다. `kpi` = `sm:grid-cols-2 lg:grid-cols-4`, `three` = `lg:grid-cols-[1fr_1.6fr_1fr]`, `two` = `lg:grid-cols-2`, `spread` = `lg:grid-cols-[1.2fr_1fr_1fr]`(`frontend/src/pages/overview/OverviewBody.tsx:SCREEN`). 고친 판은 `min-[1101px]:` 였으나(`ef089bd`) 되돌려졌다.
- **시험**: 화면 시험 `fills the width with 24px sides and stacks rows below 1101px [f5-2차-2 A5-31]` 이 `45ca81e` 동작에서 **실패**한다. 이 시험이 지금 유일하게 실패로 남은 것이다(화면 380 중 379 통과).
- **증거**: A3-2 · A5-31.

## (b) 375px 에서 개요 가로 넘침 - 「고치지 않음」

- **보이는 모습**: 375px 폭에서 개요 내용 폭이 586px 까지 늘어 가로로 넘친다(verify: scrollWidth 586, 고친 판에서는 창 폭 375 에 360).
- **코드 이유**: lg 아래에서 `three` · `two` · `spread` 격자에 열 정의가 없어(`grid gap-4` 만) 자동 트랙이 칸 안 내용의 최소 폭만큼 늘어난다. 레벨 표가 `min-w-130`(130 단위, 약 520px)이라 그 폭이 트랙을 민다(`frontend/src/pages/overview/OverviewBody.tsx:SCREEN`, `frontend/src/pages/overview/LevelTable.tsx`). 고친 판은 한 칸 트랙 `grid-cols-1`(`76eb380`)이었으나 되돌려졌다.
- **시험**: 단위 시험 없음(브라우저 확인 항목). 시험이 지금 동작을 고정하지 않아 통과 목록에서는 안 잡히지만 판정은 실패다(A4-20).
- **범위**: 개요에 대한 한계이고 TV 화면(`/tv`)은 고정 무대라 해당 없음.

## (c) 2x2 칸 수 ≠ 사람별 줄 수 - 「고치지 않음」

- **보이는 모습**: 개요의 2x2 카드(둘 다 사용 · Jira만 · Smartsheet만 · 둘 다 미사용)에서 칸을 누르면 사람별 화면이 열리는데, 칸의 숫자와 열린 목록의 줄 수가 다르다. 합성 스택 첫 판정 예: 칸 9 · 78 · 20 · 20 에 줄 118 · 98 · 40 · 19(verify A8-5 · I21).
- **코드 이유**: 칸은 필터 정의가 서로 다르다. 2x2 는 사람마다 `j.used === true` · `s.used === true` 두 값으로 네 칸 중 하나에만 센다(`frontend/src/pages/overview/overviewMath.ts:crossCounts`). 링크는 칸마다 `f=used`(둘 다 사용) · `f=used&tool=j`(Jira만) · `f=used&tool=s`(Smartsheet만) · `f=idle`(둘 다 미사용)을 연다(`frontend/src/pages/overview/CrossCard.tsx:CELLS`). 그런데 사람별 필터에서 두 도구 보기는 어느 한 도구라도 그 상태면 세고, `tool=` 은 그 도구 하나만 본다(verify 물음 2). 그래서 「둘 다 사용」 링크(`f=used`)는 한 도구만 쓰는 사람도 포함하고, 「Jira만」 링크(`tool=j`)는 Smartsheet 도 쓰는 사람을 포함한다. 칸 전용 필터(`cell=`)를 만든 판(`d8511e5`)은 되돌려졌다.
- **시험**: 시험은 지금 동작(줄 수가 다름)을 고정해 둔다. 판정은 실패(A8-5 · I21).
- 같은 뿌리: 사람별 Jira 미사용 줄 수와 카드 미사용 수가 다를 수 있다(같은 도구 계정이 둘인 사람을 한 사람으로 합침, verify 물음 3 · I23). 설명 머리는 고친 판(`7a51224`)에만 있다.

## (d) 화면 계산 둘: 두 도구 합 1인당 · 미사용 구간 - 「고치지 않음」

- **보이는 모습**: 개요 화면이 서버 값이 아니라 브라우저에서 새 지표를 계산한다. 기획의 불변 조건 4(「화면은 필터 · 검색 · 정렬 · 퍼센트 반올림 · 색 구간만」)에 어긋난다(verify A4-2 · I24).
- **코드 이유**(`frontend/src/pages/overview/overviewMath.ts`)
  - 두 도구 합 1인당: `totalsOf` 가 도구별 `account_items` 를 더해 `divHalfUp(accountItems, used)` 로 `perPerson` 을 만든다. TV 는 서버 `total.per_person`(`backend/usage/services/tv.py:total_headline`)을 그대로 쓰므로 두 곳이 같은 정의를 따로 둔다.
  - 미사용 구간: `idleSpans` 가 사용 안 하는 사람의 두 도구 `last` 중 늦은 날과 오늘의 차를 구해 1~30 · 31~60 · 61~90 · 90+ · 기록 전 다섯 칸으로 센다. 「기록 전」 판정은 이른 쪽 `history_from`(`historyStart`) 기준이다. TV 는 서버 `idle_bins`(`services/tv.py:persons_view`, 칸 이름 `none`)를 쓰고 이름표도 개요 「기록 전」 ↔ TV 「없음」으로 다르다(verify 물음 20).
- **고치지 않은 것**: 서버로 옮긴 판(`b0d99f5` · `85cdede`)은 되돌려졌다. 허용으로 남긴 것: 2x2 세기, 80% 지점(`concentration`).
- **시험**: 시험 없음(코드 읽기 판정).

## (e) 증감 과장 - 「고치지 않음」

- **정의**(기획 e4, 2026-12-21): 숫자 카드 · TV 보드의 증감(▲ n)은 「현재 30일 - 직전 30일」 이다. 직전 30일이 활동 기록 시작일(`history_from`, 운영 2026-11-18) 앞에 걸치면 기록이 없는 날이 0(활동 없음)으로 더해져 직전 값이 실제보다 작고, 증감이 실제 변화보다 크게 보인다.
- **운영 예**(2026-12-21 TV API): 현재 11-21 ~ 12-20, 직전 10-23 ~ 11-21. 직전 기간에 기록이 있는 날은 11-18 ~ 11-21 나흘뿐이라 활동 건수 증감이 「▲ 5,829」 로 떴다.
- **코드 자리**: 화면은 뺄셈만 하고 직전 기간이 기록 시작일로 다 덮였는지 보지 않는다. 서버도 `prev` 에 기록이 덮은 날 수를 주지 않는다.
  - TV `frontend/src/tv/boards/UsageBoard.tsx`: `items - prev.items` 꼴 넷(전체 활동 건수 · Jira · Smartsheet · 1인당).
  - TV `frontend/src/tv/boards/AccountsBoard.tsx`: 사용 · 미사용 수 증감(`used - prev.used`, `unused - prev.unused`). 사용률은 증감 없이 값만 보인다.
  - 웹 `frontend/src/pages/overview/KpiCompare.tsx:toolDiff`: 숫자 카드 도구별 증감.
  - 그 밖에 직전 30일 계정 수는 그때 저장된 계정 목록이 없으면 오늘 목록으로 대신한다(`backend/usage/services/tool_summary.py:period_accounts`, 도구 `accounts_note` 에 「계정 목록 저장 전」).
- **상태**: 고치지 않음.

## (f) `since.reclaim` 날짜 - 「고치지 않음」

- **보이는 모습**: TV 회수 칸(보드 6 · 합본 · 돈/좌석 보드의 안 산 좌석 · 폭포)에 「MM-DD 부터 보입니다」 가 뜬다. 이 날짜가 회수 숫자가 실제로 채워지는 날과 다를 수 있다.
- **어떤 날짜인가**(`backend/usage/services/tv.py:since_view`, `note_day`)
  - `since.reclaim.from` = 계정 목록 저장 시작일의 두 도구 중 늦은 것(`first_saved_day`, 도구 하나라도 저장이 없으면 null).
  - `since.reclaim.since` = 회수를 셀 수 없는 도구(`reclaim.target` 이 null)들의 `reclaim.note` 문장 안 첫 `YYYY-MM-DD` 날짜 중 가장 늦은 것. 셀 수 없는 도구가 없거나, 그런 도구의 note 에 날짜가 하나라도 없으면 `since.reclaim` 전체가 null.
  - note 문장은 `services/reclaim.py:tool_reclaim` 이 만든다. 날짜가 들어가는 경우는 기간 길이 문구 「이 길이(n일)는 시작일 YYYY-MM-DD 부터 표시」 하나이고(날짜 = `max(저장 첫날 + 1일, history_from + 일수)`), 「계정 목록 저장 전」 · 「활동 기록 수집 전」 note 에는 날짜가 없다.
- **오해를 부르는 점**
  1. 날짜는 note 문장에서 정규식으로 뽑은 것이다. 문장 모양이 바뀌면 날짜가 안 잡혀 null 이 된다. 「계정 목록 저장 전」 · 「활동 기록 수집 전」 상태에서는 날짜가 없어 「직전 30일 기록이 쌓이면 보입니다」 가 뜬다.
  2. 이 날짜는 두 도구 공용이고 큰 숫자 · 폭포 · 안 산 좌석 · 월별 회수 모두에 같은 날짜가 붙는다. 도구마다 채워지는 날은 다를 수 있다(verify 물음 15).
  3. 월별 그림(`months`)의 날짜는 다른 규칙(저장 시작 달의 다음 달 1일)이다. 같은 보드 6 안에서 큰 숫자 칸(`reclaim` 날짜)과 월별 막대(`months` 날짜)의 「부터」 날짜가 다르다(확인: `ReclaimBoard.tsx` 가 큰 숫자는 `since.reclaim`, `MonthsOr` 는 `since.months` 를 쓴다).
  4. 90일+ 날짜(`since.review`)는 늦은 `history_from` 기준인데, 개요 미사용 구간 「기록 전」은 이른 `history_from` 기준이다(verify 물음 16).
  5. `ACTIVITY_BACKFILL_DAYS` 가 기본 30 보다 크면, 활동은 덮이지만 계정 변동 기록이 없는 달이 null 이 아니라 0 으로 나온다(verify 물음 17, 기본값에서는 안 생김). 월별 회수 값이 모든 제거를 센다는 점은 [3-screens-tv.md](3-screens-tv.md) 보드 6 참고.
- **시험**: `TvSinceTest` 가 현재 정의를 고정한다. 통과.
