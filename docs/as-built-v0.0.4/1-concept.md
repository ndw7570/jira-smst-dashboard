# v0.0.4 최종 기획안 1 - 개념 (코드 기준, as-built)

- 기준: 저장소 HEAD `3ef6988`, 앱 코드 = `45ca81e`. 계획 문서가 아니라 코드에서 뽑았다.
- 경로는 `backend/usage/` 아래. 표기 `파일:함수`.
- 기획 문서와 코드가 다른 곳은 `**[기획 문서와 다름]**` 로 표시하고 "기획 / 코드" 한 줄을 붙였다.

## 1. 용어

| 용어 | 코드상 정의 | 근거 |
|---|---|---|
| 사용 | 조회 계정 중 조회 기간 안 `activity` 가 1줄 이상인 계정. `used_keys = 조회 계정 ∩ 활동 있는 user_key` | `services/tool_summary.py:summarize_tool` |
| 미사용 | 조회 계정 중 사용이 아닌 것. `unused = 계정 수 - 사용 수`. 사람 단위로는 어느 한 도구 칸이라도 `used` 가 False 이면 미사용(칸이 없는 도구는 안 따짐) | `services/tool_summary.py:summarize_tool`, `services/persons.py:has_unused` |
| 계정 | 도구별 "좌석으로 세는" 사용자. Jira = `JiraUser` 중 `assignable` 과 `account_type=atlassian` 과 `active` 이고 `is_deleted` 아님. Smartsheet = `SsUser` 중 `is_deleted` 아님, 플랜 사용자 조회가 한 번이라도 성공했으면 `seat_type` 이 MEMBER 또는 PROVISIONAL_MEMBER 이고 `status` 가 ACTIVE 또는 PENDING. 한 번도 성공하지 못했으면(403 대체) 살아 있는 `SsUser` 전부. user_key = Jira `account_id`, Smartsheet 소문자 이메일 | `services/accounts.py:account_list`, `plan_users_known` |
| 조회 계정 | 조회 종료일 E 날의 계정 목록. 오늘이면 지금 계정 목록, 아니면 E 이하에서 가장 늦은 `AccountDay` 저장분. 저장분이 없으면 지금 목록 + 안내 문구 | `services/accounts.py:list_on`, `services/tool_summary.py:period_accounts` |
| 사람 | 두 도구(와 같은 도구의 여러 계정)를 사람 합치기 키로 묶은 한 줄. 저장하지 않고 요청 때 계산. `{name, email, j, s}`, 그 도구 계정이 없으면 칸이 null(화면 "계정 없음") | `services/persons.py:build_persons` |
| 항목 | 활동의 대상 한 개. Jira = 이슈, Smartsheet = 행(`activity.item_id`). 활동 건수 = 서로 다른 항목 수 | `services/tool_summary.py:summarize_tool` (`items`), `models/history.py:Activity` |
| 활동 | `activity` 표 한 줄 = (도구, user_key, 항목, KST 날짜) 유일. 판정에 쓰는 것은 이 표 하나 | `models/history.py:Activity` |
| 회수 대상 | 비교 목록(직전 기간 마지막 날 S-1 의 그날 목록)에 있고 직전 기간 활동이 0건인 계정 | `services/reclaim.py:tool_reclaim` (`target`) |
| 회수 | 회수 대상 중 조회 계정에 없는 계정 (`target - facts.accounts`) | `services/reclaim.py:tool_reclaim` (`reclaimed`) |
| 신규 | 조회 계정에 있고 비교 목록에 없는 계정 (`facts.accounts - compare_keys`) | `services/reclaim.py:tool_reclaim` (`new`) |
| 남은 대상 | 조회 계정 중 조회 기간 미사용 수 (`remaining = 조회 계정 - 사용`). 항상 숫자 | `services/reclaim.py:tool_reclaim` |
| changed | `AccountEvent.kind` 의 세 번째 값("수정"). 코드상 Smartsheet 좌석 종류 변경(`seat_changed_at`)이 있고 전날 목록과 오늘 목록 양쪽에 있는 계정만. Jira 는 없음 | `services/accounts.py:changed_keys`, `models/history.py:AccountEvent` |
| 기록 전 | 개요 "미사용 기간" 막대의 마지막 칸 이름. 마지막 활동이 없는 미사용 사람(활동 기록 시작 전부터 안 씀). TV 응답은 키 `none`, TV 합본 이름표는 "없음". 계정 회수 안내 문구는 별개로 "계정 목록 저장 전" / "활동 기록 수집 전" | `frontend/src/pages/overview/overviewMath.ts:IDLE_LABELS`, `services/tv.py:idle_bin`, `services/reclaim.py` (NOTE_*) |
| 90일+ | TV "검토 대상". 미사용 사람 중 마지막 활동이 오늘 기준 90일보다 오래된 사람 수(`REVIEW_AFTER = 90`). 마지막 활동이 아예 없으면 90일+ 가 아니라 `none` 칸 | `services/tv.py:idle_bin`, `persons_view` |

**[기획 문서와 다름]** (changed 판정 구간)
기획: 직전 성공 전체 수집의 시작 시각 이후 ~ 이번 수집 시각 / 코드: 전날(`prev_day`) KST 하루 안에 시작한 성공 Smartsheet 전체 수집(403 대체 회차 제외)이 있을 때만 그 시작 시각을 쓰고, 없으면 날짜 구간 (prev_day, 오늘] 로 돌아간다 (`services/accounts.py:listing_run_start`, `changed_keys`).

## 2. 판정 규칙과 기준일

| 기준 | 코드상 값 | 근거 |
|---|---|---|
| 오늘 | 요청 시각의 KST 날짜 | `services/api_time.py:kst_day` (KST = Asia/Seoul) |
| 조회 기간 | `from`, `to` 둘 다 없으면 최근 30일(오늘-29 ~ 오늘). 둘 다 있어야 하고 형식 `YYYY-MM-DD`, 시작 <= 종료 <= 오늘, 길이 <= `DASHBOARD_MAX_DAYS`(기본 365), 양 끝 포함. 어기면 `PeriodError` | `services/period.py:parse_period` |
| 직전 기간 | `prev_start = 시작 - 길이일`, `prev_end = 시작 - 1일` (바로 앞, 같은 길이) | `services/period.py:Period` |
| 일 상세 날짜 | `tool` 은 jira 또는 smartsheet, 날짜 <= 오늘, 오늘 - (`max_days` - 1) 이후 | `services/day.py:parse_day_query` |
| TV 기간 | 고정 최근 30일(`TV_DAYS = 30`), 직전도 같은 길이 | `services/tv.py:tv_period` |
| history_from(활동 기록 시작일) | 도구별로 가장 이른 성공 전체 수집(`CollectRun kind=full status=ok`)의 `started_at` KST 날짜 - `ACTIVITY_BACKFILL_DAYS`. 그런 회차가 없으면 None | `services/accounts.py:history_from` |
| ACTIVITY_BACKFILL_DAYS | 기본 30, 1 이상 정수(아니면 시작 오류). 쓰이는 곳 셋: history_from, Smartsheet 첫 읽기의 활동 하한(`오늘 - N일 00:00 KST`), Jira 채우기 대상 구간 | `config/settings.py:ACTIVITY_BACKFILL_DAYS`, `services/activity.py:backfill_start`, `services/fill_jira.py:days_to_fill` |

판정 순서(`services/tool_summary.py:summarize_tool`):

1. 조회 계정 = E 날 목록. 저장분이 E 보다 이르면 `accounts_note` "MM-DD 목록 기준", 저장분이 없으면 지금 목록 + "계정 목록 저장 전 기간 · 현재 목록 기준".
2. 조회 기간 `activity` 를 읽어 항목, 사용자, 단위(Jira 프로젝트, Smartsheet 시트)로 묶는다.
3. 사용 = 조회 계정 ∩ 활동 있는 user_key. 조회 계정에 없는 활동자는 `outsiders` 로만 센다(활동 건수 `items` 에는 포함, 계정 수와 사용/미사용에는 불포함).
4. `account_items` = 사용 계정의 활동만으로 센 서로 다른 항목 수. `per_person = account_items / 사용`, 0.5 올림(ROUND_HALF_UP), 사용 0 이면 0.
5. 활동 없는 단위(`quiet`) = 살아 있는 단위 중 조회 기간 활동 0건. `last_day` 는 E 이하 마지막 활동일.

회수 판정(`services/reclaim.py:tool_reclaim`). 숫자를 비우고 `note` 만 내는 경우를 위에서부터:

| 조건 | `target`, `reclaimed`, `new` | `note` |
|---|---|---|
| `AccountDay` 가 하나도 없음 | null | "계정 목록 저장 전" |
| `history_from` 이 None | null | "활동 기록 수집 전" |
| 비교 목록(`list_on(S-1)`)이 없거나 `history_from` > 직전 기간 시작 | null | "이 길이(N일)는 시작일 YYYY-MM-DD 부터 표시" (날짜 = max(첫 저장일+1, history_from + N일)) |
| 위가 아니고 비교 목록 날짜 != S-1 | 계산함 | "MM-DD 목록과 비교" |
| 그 밖 | 계산함 | null |

- 두 도구 합 `reclaim_total` 은 한 도구라도 해당 칸이 null 이거나 그 도구 조회가 실패(null)이면 그 칸 null (`services/reclaim.py:reclaim_total`).
- 회수 목록의 날짜, 사유는 비교 목록 날짜 < `day` <= E 인 가장 늦은 `AccountEvent(removed)`, 신규는 `added` 에서 가져온다. 없으면 null (`services/reclaim.py:latest_events`).
- 계정 변동 사유: Jira 는 삭제, 비활성, 배정 해제, 기타. Smartsheet 는 삭제, 비활성, 초대 거절, 좌석 변경(`changed_at` = `seat_changed_at`), 기타 (`services/accounts.py:jira_reason`, `smartsheet_reason`).
- 일별 계정 목록과 변동은 전체 수집이 쓴다(`services/accounts.py:write_day`). 같은 날 다시 돌면 그날 줄을 지우고 다시 쓴다. 첫 저장이면 변동을 쓰지 않는다. Smartsheet 403 대체 회차는 쓰지 않는다(`services/full_smartsheet.py:run`).

도구 오류 처리(`services/summary.py:summarize_with_facts`): 도구 상태(`status.tool_state`)에 `error` 가 있으면 그 도구의 `tools.<도구>` 는 null, 사람의 그 도구 칸도 null, Smartsheet 면 `risk` 도 null.

## 3. 사람 합치기 규칙

근거: `services/judge.py:person_key`, `norm`, `services/persons.py:build_persons`.

| 규칙 | 내용 |
|---|---|
| 키 | 이메일이 있으면 `e:<소문자 이메일>`. 없으면 이름에서 공백(JS 공백 문자 전부)과 밑줄을 뺀 소문자 `n:<값>`. 둘 다 비면 `u:<user_key>` 로 혼자 한 사람 |
| 이메일 출처 | Jira = `JiraUser.email`(없는 경우가 많음, 그러면 이름 키), Smartsheet = user_key 자체 |
| 묶는 범위 | 두 도구 사이뿐 아니라 같은 도구의 여러 계정도 같은 키면 한 사람. 같은 도구 계정이 여럿이면 `used` = 하나라도 사용, `last` = 가장 늦은 날, `count` 와 `units` = 항목 합집합 |
| 이름, 이메일 | 이름은 Jira 표시 이름 우선, 없으면 Smartsheet 이름, 그것도 없으면 첫 user_key. 이메일은 Jira 것 우선, 없으면 Smartsheet 것, 없으면 빈 문자열 |
| 정렬 | 미사용인 칸이 있는 사람 먼저(칸이 null 인 "계정 없음" 은 미사용 아님), 그다음 이름, 이메일 |
| 칸 | `{used, last, count, units}`. `last` = E 이하 마지막 활동일, `units` = 단위별 건수 내림차순 |
| 단위 참여자, 일 상세 | 같은 키 규칙으로 `counted_people` 가 묶는다 (`services/persons.py:counted_people`) |

## 4. 가림 규칙 (TV, 서버가 한다)

TV 응답(`GET /api/usage/tv/`, `services/tv.py:build`)에는 이메일과 이름 원문이 없고, 이름이 나가는 자리는 `mask()` 를 거친다. 프로젝트 · 스페이스 · 시트 이름은 가리지 않는다.

`services/tv.py:mask(name)` 규칙 (위에서부터 처음 맞는 것):

| 입력 | 출력 | 예 |
|---|---|---|
| 비었거나 첫 글자가 글자(`isalpha`)가 아님(숫자, `_` 등) | `이름 없음` | `_x` |
| 첫 글자에 대소문자가 없음(한글, 한자, 가나) | 첫 글자 + `○○` | `김민수` -> `김○○` |
| 그 밖(대소문자 있는 글자), 둘째 글자도 글자 | 앞 두 글자 대문자 + `***` | `Hong` -> `HO***` |
| 그 밖, 둘째 글자가 없거나 글자가 아님 | 첫 글자 대문자 + `***` | `a@x` -> `A***` |

- 가림이 적용되는 자리: 계정 변동 최근 목록(`events_view`), 회수 목록(`reclaimed_list_view`), 개인별 현황 7줄(`persons_view`). 이름 원문이 없어 user_key 로 대신 들어온 값(이메일 조각)도 같은 규칙을 거친다.
- 이메일은 TV 응답 어디에도 없다. 개인별 현황 칸에는 `used, last, count, units` 만 나간다(`person_cell`).
- 일반 모드(`GET /api/usage/dashboard/` 등)는 가리지 않는다.
- 접근 제한(보조): `TV_ENABLED=False` 면 404, `TV_ALLOWED_NETS` 밖이면 403 (`usage/roles.py:TvEnabled`, `TvNetworkOnly`).

금액 (`services/tv.py:prices`, `money_view`):

| 조건 | 결과 |
|---|---|
| `TV_SHOW_MONEY` 가 꺼짐(기본), 또는 `TV_SEAT_PRICE_JIRA` 와 `TV_SEAT_PRICE_SMARTSHEET` 중 하나라도 없음 | `money` = null. 보드는 좌석 수만 |
| 켜짐 + 단가 둘 다 있음 | `money` 에 좌석 비용(`seat_cost`), 새는 돈(`leaking`), 아낀 돈(`saved`), 새로 안 산 좌석(`not_bought`), 누적(`saved_total`), 연환산(`annual` = 누적 x 12), 월별 합, 폭포 끝값 |

- 금액 = 좌석 수 x 월 단가. 한 항목이라도 어느 도구 값이 null 이면 그 합은 null (`sum_or_none`).
- 단가 자체는 응답에 나가지 않는다.
