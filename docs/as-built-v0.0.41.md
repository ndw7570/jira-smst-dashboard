# v0.0.41 바뀐 점 (v0.0.4 대비, as-built)

v0.0.4(앱 코드 `45ca81e`, 운영 zip `jira-smst-dashboard-v0.0.4-server.zip` 은 보관) 위에 [as-built-v0.0.4/5-known-limits.md](as-built-v0.0.4/5-known-limits.md) 의 (e) 증감 과장 · (f) `since.reclaim` 날짜 두 가지만 고쳤다. 나머지 (a) ~ (d) 와 그 밖의 동작은 [as-built-v0.0.4/](as-built-v0.0.4/0-index.md) 그대로다. 고침 방향은 기획 `plan/specs/v0.0.4-TV대시보드/design.md` 맨 위 「증감 과장 고침 방향(2026-12-22)」(e4 · 0c 합의)이다. 운영 zip: `jira-smst-dashboard-v0.0.4.1-server.zip`.

## 1. 증감 숫자는 그대로, 직전 기간 실제 날수를 함께 보임

- **새 용어 직전 날수(`covered`)**: 직전 기간(조회 기간 바로 앞, 같은 길이) 가운데 그 도구의 활동 기록 시작일(`history_from`) 이후 달력 날수. `max(0, 직전 끝 - max(직전 시작, history_from) + 1)`. 활동이 있었는지와 상관없이 날짜로만 센다. `history_from` 이 없으면 0, 도구 응답이 없으면 null.
- **API**: `GET /api/usage/dashboard/` 와 `GET /api/usage/tv/` 의 `prev` 에 `covered: {jira, smartsheet}` 한 칸(`backend/usage/services/summary.py:covered_days`). 다른 칸은 그대로다.
- **두 도구 합 증감**: 두 도구 중 짧은 쪽 날수를 쓴다(`frontend/src/format.ts:shortestCovered`).
- **꼬리표 문구**: 날수가 1 이상이면 「직전 n일」, 0 이면 「직전 기록 없음」(`format.ts:prevTag`).

| 자리 | v0.0.4 | v0.0.41 |
|---|---|---|
| 웹 개요 숫자 카드 증감 줄(사용률 · 활동 건수 · 1인당) | `▲ 3,359 직전 30일` | `▲ 3,359 직전 5일`(두 도구 중 짧은 쪽), 0 이면 `직전 기록 없음` |
| 웹 개요 도구별 말풍선 | `Jira ▲ 10` | 그 도구 날수가 조회 길이보다 짧을 때만 `Jira ▲ 10 · 직전 5일` |
| 웹 개요 안내 줄 | `Jira: 2026-11-18 이후 활동만` 등 | 그대로. 「Jira 비교 11-18 ~ 11-22 (5일)」 줄은 넣었다가 뺐다(사용자 2026-12-22 「행 자체가 무너지므로 보이지 말아」) |
| TV 머리 | `최근 30일 · 직전 30일과 비교` | `최근 30일 · 직전 5일과 비교`, 0 이면 `최근 30일 · 직전 기록 없음` |
| TV 보드 1 좌석 구성 카드 설명 | `사용 · 미사용 · 직전 30일 대비` | `직전 n일 대비`, 0 이면 `직전 기록 없음` |
| TV 보드 2 숫자 카드 4개 | `▲ 8 직전 30일` | 도구별 날수(합계 · 1인당은 짧은 쪽) |
| TV 합본 사용 · 활동 건수 증감 | `▲ 8` | 짧을 때만 `▲ 8 · 직전 5일` |

날수가 조회 길이와 같으면(기록이 충분하면) 화면은 v0.0.4 와 같다. 일평균 환산은 하지 않는다(합의).

## 2. TV 회수 칸 「MM-DD 부터 보입니다」 날짜

- **v0.0.4**: 회수 note 의 날짜(`이 길이(30일)는 시작일 X 부터 표시` 의 X, 조회 **시작일**)를 그대로 `since.reclaim` 에 넣었다. TV 조회는 오늘까지 30일이라 회수가 처음 셈해지는 날은 X + 29일인데 X 를 보여 줘서, 운영에서 실제 01-17 인 날을 「12-19 부터」로 보였다.
- **v0.0.41**: `since.reclaim.since` = X + 29일(`backend/usage/services/tv.py:since_view`). 운영 값(첫 계정 목록 저장 12-18, 활동 기록 시작 11-18)이면 2027-01-17.

## 3. 시험

- 새 시험: 백엔드 `PrevCoveredTest` 2개(`usage/tests/test_dashboard_api.py`), `test_short_history_gives_prev_covered_days`(`test_tv_api.py`), 화면 `short previous period [v0.0.41]` 5개(`OverviewPage.test.tsx` 2 · `TvPage.test.tsx` 3). 개요 시험은 안내 줄에 「비교 11-」 가 없음을 확인. 바꾼 시험: `prev` 모양 두 곳, `since.reclaim` 기대값 12-02 → 12-31.
- 픽스처: `test/fixtures/dashboard.ts` · `tv.ts` 에 `covered`(조회 길이와 같은 값), `integrity-dashboard.json` · `integrity-tv.json` 의 `prev` 에 같은 규칙으로 계산한 `covered`(모두 30).
- 결과: [§ 결과](#결과) 참고.

## 결과

백엔드 841 통과 · 실패 0, 규칙 검사 위반 0. 화면 385 중 384 통과 · 실패 1, lint · tsc · build 통과. 실패 1건은 v0.0.4 부터 있던 `fills the width with 24px sides and stacks rows below 1101px [f5-2차-2 A5-31]`(as-built-v0.0.4 5장 (a), 고치지 않음)이다.
