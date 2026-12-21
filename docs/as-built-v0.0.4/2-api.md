# 2. API (as-built, 코드 기준 HEAD 3ef6988 = 앱 코드 45ca81e)

초안. 코드에서 읽은 것이고 사람이 검토해야 한다. 경로 기준 파일: `backend/config/urls.py`, `backend/usage/urls.py`, `backend/users/urls.py`.

## 2.1 공통

| 항목 | 코드의 동작 | 위치 |
|---|---|---|
| 성공 봉투 | `{success:true, code, code_no, message, meta:{count}, results}`. 아래 응답 칸은 모두 `results` 안 | `backend/core/views/response.py:envelope` |
| 오류 봉투 | `{success:false, code, code_no, message, errors[], request_id}` + 헤더 `X-Request-ID` | `backend/core/exceptions.py:frame_exception_handler` |
| 인증 | JWT Bearer(`TempPasswordGateAuthentication`). 임시 비밀번호 상태면 `open_with_temp_password` 뷰(me, password, logout) 말고는 403 | `backend/users/auth.py` |
| 기본 속도 제한 | anon 30/min, user 1000/hour, login 5/min | `backend/config/settings.py` REST_FRAMEWORK |
| 시스템 관리자 쓰기 | 미들웨어가 시스템 관리자의 쓰기(GET 외)를 403 으로 막음. 예외: `/users/*`, `/admin/login|logout/`, `SYSTEM_ADMIN_WRITABLE_PATHS`(= `/api/usage/collect/full/` 하나) | `backend/core/middleware/system_admin.py` |
| 시각 | `*_at` 칸은 epoch ms(정수), 날짜는 `YYYY-MM-DD` 문자열, `kst_day` = KST 날짜 | `backend/usage/services/api_time.py` |
| 열람 등급 | `IsOperatorOrAbove` = 등급 operator 이상(operator, admin, master). 비로그인 401, 그 미만 403 | `backend/usage/roles.py`, `backend/users/tier.py:at_least` |
| 상태 API | `GET /api/usage/status/` 없음(urls 에 없음). 수집 상태는 dashboard 의 `J` · `S` | `backend/usage/urls.py` |
| 설정 API | settings 를 노출하는 엔드포인트 없음. `site` 라벨만 dashboard 에 실림 | `backend/usage/services/settings_view.py:site_labels` |

엔드포인트 목록(usage):

| 메서드 | 경로 | 권한 | 뷰 |
|---|---|---|---|
| GET | `/api/usage/dashboard/` | 운영자 이상 | `backend/usage/views/dashboard.py:DashboardView` |
| GET | `/api/usage/unit/` | 운영자 이상 | `backend/usage/views/unit.py:UnitView` |
| GET | `/api/usage/day/` | 운영자 이상 | `backend/usage/views/day.py:DayView` |
| GET | `/api/usage/tv/` | 로그인 없음, TV 규칙(2.5) | `backend/usage/views/tv.py:TvView` |
| POST | `/api/usage/collect/full/` | 시스템 관리자(master)만 | `backend/usage/views/collect.py:CollectFullView` |

그 밖: `/schema/`, `/docs/`, `/redoc/`(drf-spectacular), `/admin/`, 앱 `sample` 이 설치돼 있으면 `/api/sample/`(이 문서 범위 밖).

## 2.2 GET /api/usage/dashboard/

### 쿼리

| 이름 | 기본 | 검증 | 오류 |
|---|---|---|---|
| `from` | 둘 다 없으면 오늘-29일 | `YYYY-MM-DD` 형식 + 실제 날짜 | 400 `INVALID_PERIOD`(40005) |
| `to` | 둘 다 없으면 오늘(KST) | 같음. `to` 가 오늘보다 늦으면 오류 | 같음 |

`from` 과 `to` 는 함께 주거나 함께 생략. 하나만 있으면 "from · to 를 함께 주세요". `from > to`, 길이 > `DASHBOARD_MAX_DAYS`(기본 365)도 400. 빈 문자열은 없는 것으로 본다. 검증 위치 `backend/usage/services/period.py:parse_period`. 기간 길이 L = `to - from + 1`, 직전 기간 = `[from-L, from-1]`.

### 응답 칸

| 칸 경로 | 뜻 | 계산 위치 |
|---|---|---|
| `today` | 오늘(KST 날짜) | `usage/services/summary.py:summarize_with_facts` |
| `period.from` / `period.to` / `period.days` | 조회 기간과 길이 | `usage/services/period.py:Period` |
| `prev.from` / `prev.to` | 직전 같은 길이 기간 | `period.py:Period.prev_start/prev_end` |
| `max_days` | 허용 최대 기간 = 설정 `DASHBOARD_MAX_DAYS` | `summary.py` |
| `tv_enabled` | 설정 `TV_ENABLED`(일반 화면 TV 단추 표시용) | `views/dashboard.py:DashboardView.get` |
| `tools.<jira\|smartsheet>` | 도구 블록. 그 도구 `error` 가 있으면 null | `summary.py:summarize_with_facts` |
| `tools.*.accounts` | 조회 계정 수(조회 종료일 기준 계정 목록) | `services/tool_summary.py:summarize_tool` |
| `tools.*.accounts_note` | 계정 목록 기준 설명. 저장 전이면 "계정 목록 저장 전 기간 · 현재 목록 기준", 목록 날짜가 종료일보다 이르면 "MM-DD 목록 기준", 아니면 null | `tool_summary.py:period_accounts` |
| `tools.*.used` / `unused` | 기간 활동이 있는 계정 수 / 나머지 | `tool_summary.py:summarize_tool` |
| `tools.*.outsiders` | 활동은 있으나 계정 목록 밖인 user_key 수 | 같음 |
| `tools.*.items` | 기간 활동의 서로 다른 item 수(목록 밖 포함) | 같음 |
| `tools.*.account_items` | 계정의 활동만으로 센 서로 다른 item 수 | 같음 |
| `tools.*.per_person` | `account_items / used` 사사오입 정수, used 0 이면 0 | `tool_summary.py:per_person` |
| `tools.*.levels[]` | `{key,total,active}` 셋. Jira space/project/ticket, Smartsheet workspace/sheet/row. 마지막 `total` 은 null | `tool_summary.py:summarize_tool` |
| `tools.*.tree[]` | 트리맵 노드 `{id,name,value,people,last_days,children}`. Jira 스페이스 > 상태, Smartsheet 워크스페이스 > 시트 > 상태. `id` 는 `j:`/`w:`/`s:` + 숫자(`w:other` 가능). 상태 노드 `last_days` null, 그 밖은 정수(종료일 - 마지막 활동일) | `tool_summary.py:grow_tree/finish_tree` |
| `tools.*.daily[]` | 기간 날짜마다 `{day,value}`, value = 그날 서로 다른 item 수 | `tool_summary.py:summarize_tool` |
| `tools.*.top[]` | 단위별 활동 건수 상위 10 `{id,name,value}` | 같음(`TOP_SIZE`) |
| `tools.*.quiet[]` | 살아 있는 단위 중 기간 활동 0 인 것 `{id,name,last_day,workspace}`. `last_day` 없으면 null, `workspace` 는 Jira 에서 null | 같음 |
| `tools.*.history_from` | 활동 기록 시작일. 없으면 null | `services/accounts.py:history_from` |
| `tools.*.fill_pending` | 활동 채우기 미완료 날짜 수. Smartsheet 는 항상 0, history_from 없으면 0 | `tool_summary.py:fill_pending` |
| `tools.*.reclaim.target` | 비교 목록 중 직전 기간 활동 0 인 수. 계산 불가면 null | `services/reclaim.py:tool_reclaim` |
| `tools.*.reclaim.reclaimed` | target 중 조회 계정에 없는 수. 계산 불가면 null | 같음 |
| `tools.*.reclaim.new` | 조회 계정 - 비교 목록 수. 계산 불가면 null | 같음 |
| `tools.*.reclaim.remaining` | = `unused`. 항상 숫자 | 같음 |
| `tools.*.reclaim.note` | 계산 불가 이유 또는 비교 목록 날짜 설명, 해당 없으면 null(아래 순서) | 같음 |
| `tools.*.reclaim.reclaimed_list[]` | `{name,email,day,prev_day,reason,changed_at,last}`. 변동 기록이 없으면 `day`,`prev_day`,`reason`,`changed_at` null. `changed_at` 은 UTC ISO 문자열(`...Z`). 정렬 day(null 뒤) + 이름 | 같음 |
| `tools.*.reclaim.new_list[]` | `{name,email,day}`, day 는 added 기록이 없으면 null | 같음 |
| `reclaim_total.target/reclaimed/new/remaining` | 두 도구 합. 한 도구라도 null(또는 도구 블록 null)이면 그 칸 null | `reclaim.py:reclaim_total` |
| `persons[]` | 두 도구 계정을 사람 키(이메일, 없으면 이름 정규화)로 합친 목록 `{name,email,j,s}`. 미사용 있는 사람 먼저, 그 다음 이름 | `services/persons.py:build_persons` |
| `persons[].j` / `.s` | 그 도구 계정 없으면 null, 있으면 `{used,last,count,units}` | `persons.py:cell` |
| `persons[].j.used` | 합쳐진 계정 중 하나라도 사용 | 같음 |
| `persons[].j.last` | 종료일 이하 마지막 활동일, 없으면 null | 같음 |
| `persons[].j.count` | 기간 서로 다른 item 수 | 같음 |
| `persons[].j.units` | `[단위이름, 건수]` 배열, 건수 내림차순 | 같음 |
| `risk[]` | Smartsheet 리스크 행 `{t,sh,as,ro,desc,st,m}`(기간 무관, 수정일 내림차순). Smartsheet 블록이 null 이면 `risk` 도 null. 문자 칸은 빈 문자열로 채움, `m` 은 날짜 문자열 | `services/risk.py:risk_rows` |
| `J` / `S` | 도구 수집 상태 `{at,error,stale,last_run,fill_error}` | `services/status.py:tool_state` |
| `J.at` | 마지막 성공 회차 시작 시각(ms). 성공 없으면 null | 같음 |
| `J.error` | 성공 회차가 없으면 "아직 수집 전입니다". 아니면 null. 이 값이 있으면 `tools.<도구>` 는 null | 같음 |
| `J.stale` | 마지막 완료 회차가 실패이거나 마지막 성공이 300초보다 오래되면 "Jira 갱신 지연: 마지막 성공 HH:MM(KST)". 아니면 null | 같음 |
| `J.last_run` | 채우기(fill) 제외 최근 회차 `{kind,status,started_at,finished_at,error}`, 없으면 null. `error` 는 첫 줄 200자 | `status.py:run_view` |
| `J.fill_error` | 마지막 채우기 회차가 실패면 `{error,at}`, 아니면 null. Smartsheet 는 항상 null | `status.py:fill_error` |
| `site.jira` / `site.smartsheet` | 화면 표시용 사이트 라벨(설정 `JIRA_SITE_LABEL` 또는 Jira 호스트 첫 마디, `SMARTSHEET_PLAN_LABEL`) | `services/settings_view.py:site_labels` |

`reclaim.note` 우선순위(`reclaim.py:tool_reclaim`): 1) 계정 목록 저장분이 하나도 없음 "계정 목록 저장 전" 2) 활동 기록 시작일 없음 "활동 기록 수집 전" 3) 비교 목록이 없거나 history_from > 직전 기간 시작 "이 길이(L일)는 시작일 YYYY-MM-DD 부터 표시"(1, 2, 3 은 target/reclaimed/new null + 목록 빈 배열) 4) 비교 목록 날짜 != 직전 기간 끝 "MM-DD 목록과 비교" 5) null.

도구 수집 오류(`J.error` 있음)일 때: `tools.<도구>` null, `persons` 의 그 도구 칸 null, Smartsheet 면 `risk` null.

**[기획 문서와 다름]**
기획: dashboard 최상위에 `total`(두 도구 합)과 `idle_bins`(미사용 구간 다섯) 가 있다(f4 규칙 24, 기획 문서도 "2026-12-21 되돌림" 이라 적음) / 코드: 두 칸 모두 없다. 합계 · 구간은 프런트가 `tools` · `persons` 로 계산한다(`frontend/src/pages/overview/overviewMath.ts`).

## 2.3 GET /api/usage/unit/

참여자 패널용. 권한 운영자 이상.

| 쿼리 | 기본 | 검증 | 오류 |
|---|---|---|---|
| `id` | 없음(빈 문자열) | 정규식 `[jws]:(숫자 1~18자리 \| other)`. `other` 는 `w:` 만 허용 | 형식 위반 / 없는 단위 / 삭제됐고 기간 활동 없음 / `w:other` 활동 없음 = 404 `UNIT_NOT_FOUND`(40403) |
| `from`, `to` | dashboard 와 같음 | `parse_period` 같음 | 400 `INVALID_PERIOD` |

내부에서 `summarize_tool` 을 그대로 호출해 dashboard 같은 노드 값을 쓴다(`usage/services/unit.py:unit_detail`). 그 도구가 수집 오류 상태여도 DB 값으로 답한다(오류 검사 없음).

| 칸 경로 | 뜻 | 계산 위치 |
|---|---|---|
| `id` | 요청한 노드 id | `unit.py:unit_detail` |
| `name` | 단위 이름(삭제됐으면 " (삭제됨)" 접미) | 트리 노드 또는 `unit.py:quiet_unit` |
| `tool` | `jira` / `smartsheet` | `unit.py:parse_unit_id` |
| `kind` | `space` / `workspace` / `sheet` | 같음 |
| `parent` | 시트면 `{id,name}`(워크스페이스), 나머지 null | `unit.py:find_node/workspace_ref` |
| `period.from/to/days` | 조회 기간 | `period.py` |
| `items` / `people` / `last_days` | dashboard 트리 같은 노드의 value / people / last_days. 기간 활동 없는 살아 있는 단위는 0 / 0 / null | `tool_summary.py:finish_tree` |
| `persons[]` | 조회 계정에 있는 참여자만 사람 키로 합침 `{name,email,count,last,listed}`. `listed` 는 항상 true, `last` 는 이 단위 마지막 활동일(항상 날짜). count 내림차순 | `unit.py:unit_persons` |
| `outsiders` | 목록 밖 참여자 수 | `unit.py:unit_detail` |
| `children[]` | 트리 같은 노드의 children(상태 노드 또는 시트) | 같음 |
| `last_day` | 종료일 이하 이 단위 마지막 활동일, 없으면 null(소속 규칙 미적용, `activity.unit_id` 그대로) | `unit.py:last_activity` |
| `last_persons[]` | 그날 이 단위 활동한 조회 계정 사람 `{name,email,count}`. `last_day` null 이면 빈 배열 | `persons.py:counted_people` |

## 2.4 GET /api/usage/day/

하루 활동 패널용. 권한 운영자 이상.

| 쿼리 | 기본 | 검증 | 오류 |
|---|---|---|---|
| `tool` | 없음 | `jira` 또는 `smartsheet` | 400 `INVALID_DAY`(40007) |
| `day` | 없음 | `YYYY-MM-DD`, 오늘 이전, 오늘-(`DASHBOARD_MAX_DAYS`-1)일 이후 | 400 `INVALID_DAY` |

검증 위치 `usage/services/day.py:parse_day_query`.

| 칸 경로 | 뜻 | 계산 위치 |
|---|---|---|
| `tool` / `day` | 요청 값 | `day.py:day_detail` |
| `items` | 그날 서로 다른 item 수(= dashboard `daily` 그날 값) | `day.py:day_detail`(`summarize_tool` 의 daily[0]) |
| `people` | 그날 활동한 사람 수(목록 밖 포함) | 같음 |
| `persons[]` | 그날 목록에 있는 사람 `{name,email,count}`, count 내림차순 | `persons.py:counted_people` |
| `outsiders` | 목록 밖 사람 수 | `tool_summary.py:summarize_tool` |
| `units[]` | Jira 스페이스 / Smartsheet 시트별 `{id,name,value,people}`, value 내림차순 | `day.py:unit_nodes` |

활동 없는 날은 200 + 0 과 빈 배열.

## 2.5 GET /api/usage/tv/

TV 모드 전용, 로그인 없이 호출(`authentication_classes = []`). 쿼리 없음(최근 30일 고정, 직전 30일 비교). 계산은 `usage/services/tv.py:build`.

### 접근 규칙(`usage/roles.py`, 위 순서대로 검사)

| 순서 | 조건 | 결과 |
|---|---|---|
| 1 | 설정 `TV_ENABLED` 꺼짐 | 404 `TV_DISABLED`(40404) |
| 2 | 클라이언트 IP 가 `TV_ALLOWED_NETS`(기본 10/8, 172.16/12, 192.168/16, 127/8) 밖이거나 IP 해석 실패 | 403 `TV_FORBIDDEN`(40306) |
| - | IP 출처 | `NUM_PROXIES` 가 0 이 아니면 DRF `get_ident`(X-Forwarded-For), 아니면 `REMOTE_ADDR`. 운영(DEBUG 꺼짐)에서는 `DJANGO_NUM_PROXIES` 환경 변수가 필수 |
| - | 속도 제한 | 기본 anon 30/min 이 적용됨(IP 기준) |

### 가림 규칙 (`tv.py:mask`)

한글 등 대소문자 없는 글자로 시작 = 첫 글자 + "○○". 로마자 = 앞 두 글자 대문자 + "***"(둘째가 문자가 아니면 첫 글자만 + "***"). 비었거나 글자가 아닌 것으로 시작 = "이름 없음". 이메일은 응답에 없다. 단위 이름(프로젝트 · 시트)은 가리지 않는다.

### 응답 칸

| 칸 경로 | 뜻 | 계산 위치 |
|---|---|---|
| `today`, `period.*`, `prev.*` | dashboard 와 같음. 기간은 오늘-29 ~ 오늘 고정 | `tv.py:tv_period`, `summary.summarize_with_facts` |
| `tools.<jira\|smartsheet>` | 도구 블록. dashboard 에서 그 도구 `error` 면 null | `tv.py:tool_view` |
| `tools.*.accounts/used/unused/items/per_person` | dashboard 같은 칸 | `tv.py:headline` |
| `tools.*.used_rate` | `used / accounts` 백분율 정수(반올림). accounts 0 이면 null | `tv.py:percent` |
| `tools.*.accounts_note` | dashboard 와 같음 | `tool_summary.py:period_accounts` |
| `tools.*.prev.*` | 직전 30일 같은 여섯 칸 | `tv.py:headline`(직전 기간 `summarize_tool`) |
| `tools.*.daily[]` | 일별 `{day,value}` 30개 | `tool_summary.py` |
| `tools.*.top[]` | 상위 5 `{id,name,value}` | `tv.py:tool_view`(`TOP_SIZE`=5) |
| `tools.*.seat_months[]` | 최근 6개월 `{month:"YYYY-MM",value}` 월말 좌석 수. 그 달에 저장된 계정 목록이 없으면 value null. 이번 달은 지금 목록 | `tv.py:month_series` |
| `tools.*.unused_months[]` | 같은 달의 미사용 수(월말 기준 30일 활동 없는 계정). 목록 없으면 null | 같음 |
| `tools.*.reclaimed_months[]` | 그달 변동 기록 `removed` 줄 수. 항상 숫자(null 없음) | 같음 |
| `tools.*.reclaim.target/reclaimed/new/remaining/note` | dashboard 같은 칸(목록 `reclaimed_list`/`new_list` 는 없음) | `tv.py:tool_reclaim_view` |
| `tools.*.reclaim.rate` | `reclaimed / target` 백분율. target null 또는 0 이면 null | `tv.py:percent` |
| `total` | 존재하는 도구 합 `{accounts,used,unused,items,per_person,used_rate,prev}`. 둘 다 null 이면 null. `per_person` 은 계정 활동 item 합 / used 합 | `tv.py:total_headline` |
| `events.totals` / `events.prev` | 종류별 건수 `{added,changed,removed}`(조회 30일 / 직전 30일) | `tv.py:events_view` |
| `events.by_tool.<tool>` | 도구별 같은 세 건수 | 같음 |
| `events.daily[]` | 기간 날짜마다 `{day,added,changed,removed}` | 같음 |
| `events.recent[]` | 최근 5건 `{day,tool,kind,name(가림),reason}`. `reason` 은 없으면 null | 같음 |
| `persons.used` / `unused` | 사람 단위 사용 / 미사용 수(두 도구 중 하나라도 사용이면 사용) | `tv.py:persons_view` |
| `persons.review` | 미사용이면서 마지막 활동이 90일 넘은 사람 수 = `idle_bins["90+"]` | 같음 |
| `persons.used_rate` | 사용 / 전체 사람 백분율, 0명이면 null | 같음 |
| `persons.idle_bins` | 미사용 사람의 구간 수 `{"1-30","31-60","61-90","90+","none"}`. `none` = 마지막 활동 기록 없음 | `tv.py:idle_bin` |
| `persons.rows[]` | 상위 7명 `{name(가림),j,s}`. `j`/`s` 는 null 또는 `{used,last,count,units}` | `tv.py:person_cell` |
| `reclaim_total.target/reclaimed/new/remaining` | dashboard 같은 칸 | `reclaim.py:reclaim_total` |
| `reclaim_total.rate` | 회수율 정수 %, 계산 불가 null | `tv.py:reclaim_total_view` |
| `reclaimed_list[]` | 회수된 계정 최근 5건 `{day,tool,name(가림),reason}`. 날짜 있는 것 최신순, 날짜 null 은 뒤 | `tv.py:reclaimed_list_view` |
| `seats.<jira\|smartsheet>` | 도구 블록이 null 이면 null, 아니면 `{seats,unused,freed,reused,freed_total}` | `tv.py:tool_seats` |
| `seats.*.freed` | = 회수 수(`reclaim.reclaimed`), null 가능 | 같음 |
| `seats.*.reused` | `min(freed, new)`, 둘 중 null 이면 null | 같음 |
| `seats.*.freed_total` | 지금까지 전체 `removed` 변동 수(기간 무관) | 같음 |
| `seats.total` | 도구별 합. 한 도구라도 null 값이면 그 칸 null. 두 도구 모두 없으면 `total` null | `tv.py:seats_view` |
| `money` | `TV_SHOW_MONEY` 꺼짐 또는 단가(`TV_SEAT_PRICE_JIRA`, `TV_SEAT_PRICE_SMARTSHEET`) 하나라도 없음 또는 좌석 블록이 전부 null 이면 null | `tv.py:money_view`, `prices` |
| `money.seat_cost/leaking/saved/not_bought/saved_total` | 좌석 수 x 단가: seats / unused / freed / reused / freed_total. 한쪽 null 이면 null | `tv.py:priced` |
| `money.annual` | `saved_total x 12` | 같음 |
| `money.waterfall_end` | `seat_cost - leaking + saved + not_bought`, 넷 중 null 있으면 null | 같음 |
| `money.months[]` | 월별 `{month,value}` = 도구별 월 좌석 x 단가 합 | 같음 |
| `J` / `S` | `{at,error,stale}` 만(last_run, fill_error 없음) | `tv.py:build`(STATE_FIELDS) |
| `since.months/events/reclaim/review` | 각각 null 또는 `{from,since}`: 값이 보이기 시작하는 날짜. 월별 = 계정목록 저장 시작일 다음 달 1일, 변동 = 시작일 + 1, 회수 = 회수 note 의 날짜(셀 수 없는 도구 중 늦은 것), 90일+ = 활동 기록 시작일 + 90 | `tv.py:since_view` |

TV 응답에는 이메일, 단가 원값(설정 꺼짐 시), 계정 목록(`reclaimed_list` 상세 · `new_list`)이 없다. 가림은 서버에서 한다.

**[기획 문서와 다름]**
기획: `reclaimed_months` = 그달 removed 중 빠진 날 직전 30일 활동 0 인 계정 수, 셀 수 없는 달은 null(f7 규칙 8) / 코드: 그달 `removed` 변동 줄 수 전부, 활동 조건 없음, null 없음(기획도 "2026-12-21 되돌림, 다음 버전 후보" 라고 적음).

## 2.6 POST /api/usage/collect/full/

전체 수집 다시 시도 요청. 권한: `IsSystemAdmin` = 등급 master 만(그 밖 로그인 403, 비로그인 401). GET 은 405. 쓰기 막는 미들웨어의 예외 경로.

| 본문 | 검증 | 오류 |
|---|---|---|
| `tool` | `jira` 또는 `smartsheet`. 없음 / 객체가 아님 / 다른 값 | 400 `COLLECT_TOOL_INVALID`(40006) |

기다리라고 하는 경우(429 `COLLECT_WAIT`(42902), 헤더 `Retry-After` = 남은 초, 줄 추가 안 함). 검사는 그 도구 어드바이저리 락 안 한 트랜잭션(`usage/services/collect_request.py:accept`):

| 순서 | 조건 | 메시지 | Retry-After |
|---|---|---|---|
| 1 | 대기 중 요청(run 미연결) 있음 | "이미 요청됨" | 마지막 요청 후 남은 초, 없으면 60 |
| 2 | 전체 수집 회차 running | "수집 중" | 같음 |
| 3 | 마지막 요청이 60초 안 | "N초 뒤 다시 요청" | N |

성공: 202, 응답 칸 `tool`(요청한 도구), `requested_at`(epoch ms, `api_time.to_ms`). `collect_request.accept` 가 요청 한 줄을 저장한다(이 API 가 DB 에 쓰는 유일한 곳). 설정이 비어도 받는다(수집기가 실패로 기록, 확인 못 함: 수집기 쪽 코드는 이 파트에서 읽지 않음).

## 2.7 users / auth

`backend/config/urls.py` 와 `backend/users/urls.py`. 모두 `/users/` 아래. 성공은 봉투(`EnvelopeMixin` 또는 `success_response`).

| 메서드 | 경로 | 권한 | 본문 / 응답 | 비고 |
|---|---|---|---|---|
| POST | `/users/auth/login/` | 누구나, 속도 제한 login 5/min | 본문 `username`,`password`(simplejwt). 응답 `access`,`refresh` | 임시 비밀번호 기한 지났으면 401(`temp_password_expired`). 위치 `users/views.py:ThrottledTokenObtainPairView`, `users/serializers.py:LoginSerializer` |
| POST | `/users/auth/google/` | 누구나, login 5/min | 본문 `credential`. 응답 `access`,`refresh` | 구글 설정 없으면 404 `GOOGLE_LOGIN_DISABLED`(40402). 토큰 오류 401 `GOOGLE_TOKEN_INVALID`, 도메인 불일치 403 `DOMAIN_NOT_ALLOWED`, 잠긴 계정 403 `ACCOUNT_LOCKED`, 아이디 충돌 409, 연결 실패 503. 위치 `users/google_login.py` |
| POST | `/users/auth/refresh/` | 누구나(토큰 필요) | 본문 `refresh`. 응답 simplejwt 형식(회전 + 블랙리스트) | 계정 없음/잠금/비밀번호 변경 후 토큰은 거부(`users/auth.py:LiveUserRefreshSerializer`). access 30분, refresh 7일 |
| POST | `/users/auth/verify/` | 누구나 | 본문 `token` | simplejwt 기본 |
| POST | `/users/auth/logout/` | 로그인(임시 비밀번호 상태도 가능) | 본문 `refresh`. 응답 `{logged_out:true}` | 자기 토큰만, 아니면 403 |
| GET | `/users/me/` | 로그인(임시 비밀번호 상태도 가능) | `id,username,email,role,is_superuser,tier,grantable_roles[],must_change_password` | `users/serializers.py:MeSerializer`. `role` null 가능. `tier` = user/operator/admin/master |
| POST | `/users/password/` | 로그인(임시 비밀번호 상태도 가능) | 본문 `current_password`,`new_password`. 응답 `{must_change_password:false, access, refresh}` | 현재 비밀번호 틀림 400, 같은 값 불가 등은 `users/provision.py:change_password` |
| GET | `/users/accounts/` | 로그인 + 역할 부여 권한(admin 이상) | 계정 배열 `id,username,email,role,is_superuser,tier,is_active` | `users/views.py:AccountListView` |
| POST | `/users/accounts/` | 같음 | 본문 `login_id`,`role`. 201, 계정 칸 + `temp_password`,`temp_password_days`(7) | 새 계정은 일반사용자. 임시 비밀번호는 이 응답에서만 보인다 |
| PATCH | `/users/accounts/<pk>/role/` | 같음 | 본문 `role`(null 허용) | 자기보다 높거나 같은 등급은 403 |
| PATCH | `/users/accounts/<pk>/tier/` | 등급 부여 권한(admin 이상, 자기보다 낮은 등급만) | 본문 `tier` | 자기 자신 403, 같은 등급 409, 마지막 시스템 관리자 409 |
| PATCH | `/users/accounts/<pk>/active/` | 역할 부여 권한 | 본문 `is_active`,`reason`(빈 값 400) | 자기 계정, master 계정 403, 이미 그 상태 409 |
| POST | `/users/accounts/<pk>/password/reset/` | admin 이상, 자기보다 낮은 등급 | 응답 `username,temp_password,temp_password_days` | 없는 계정 404 |
| DELETE | `/users/accounts/<pk>/` | 역할 부여 권한 | 응답 `{id,anonymized:true}` | 잠금 + 익명화 |

usage 뷰 열람 등급(operator 이상)은 `tier` 로 판정한다. 계정 변경은 감사 기록(`core/audit.py`)에 남는다.

## 2.8 프런트가 무시하거나 더 계산하는 칸

근거: `frontend/src/api/{dashboard,tv,unit,day}.ts` 타입과 `frontend/src` 안 사용처 grep(정밀 추적 아님, 나머지는 확인 못 함).

| 칸 | 프런트 처리 |
|---|---|
| dashboard `site` | 타입에는 있으나 화면 코드에서 읽는 곳을 찾지 못함(무시로 보임, 확인 못 함) |
| dashboard `account_items`, `history_from`, `fill_pending`, `tools.*.accounts_note` | 개요 계산과 안내줄에서만 사용(`pages/overview/overviewMath.ts`, `NoticeLine.tsx`). 합계(두 도구 합, 1인당)와 미사용 구간은 서버 칸이 없어 프런트가 계산 |
| dashboard `max_days` | 기간 선택 최대 길이에만 사용(`period/PeriodControl.tsx`) |
| dashboard `reclaim.reclaimed_list[].prev_day`, `changed_at` | `frontend/src/format.ts` 에서 문구로 변환 |
| `J.last_run`, `J.fill_error` | 수집 패널에서만 사용(`components/CollectPanel.tsx`) |
| dashboard `tv_enabled` | TV 단추 표시에만(`components/TopBar.tsx`) |
| collect 응답 `requested_at` | 요청 후 응답 값을 읽는 코드는 없음(테스트에서만 확인). 화면은 성공 여부만 쓰는 것으로 보임, 확인 못 함 |
| unit `last_day`, `last_persons` | 활동 없는 단위 패널에서만(`unit/UnitPanel.tsx`) |
| dashboard `risk[].m` | 타입은 `string \| null` 이나 서버는 항상 날짜 문자열 |
| unit `persons[].last` | 타입은 `string \| null` 이나 서버는 항상 날짜 문자열, `listed` 는 항상 true |
| TV `tools.*.per_person` 등 | 서버 값을 그대로 표시(합본 `AllView.tsx` 는 다시 나누지 않음) |
| TV `Tv.total` 등 타입 | `Tv.total` 타입에 `prev` 포함, 서버 값과 같음. TV 응답의 `reclaimed_months` 값은 타입상 number(서버도 null 없음) |
