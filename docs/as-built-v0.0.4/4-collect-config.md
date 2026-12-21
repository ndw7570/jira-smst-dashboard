# v0.0.4 최종 기획안 4 - 수집 · 스케줄 · 설정 · 배포 (코드 기준, as-built)

- 기준: 저장소 HEAD `3ef6988`, 앱 코드 = `45ca81e`. 경로는 `backend/` 아래, 표기 `파일:함수`.
- 기획 문서와 코드가 다른 곳은 `**[기획 문서와 다름]**` 로 표시하고 "기획 / 코드" 한 줄을 붙였다.
- 실제 키 값, 주소, 계정은 적지 않는다.

## 1. 수집 종류

회차는 `CollectRun(kind, tool, status, api_calls, error, fill_day)` 한 줄. kind = `full` / `incremental` / `fill`, status = `running` / `ok` / `failed` (`usage/models/history.py:CollectRun`).

| 종류 | 하는 일 | 근거 |
|---|---|---|
| Jira 전체 | 스페이스(프로젝트) 동기화 후 배정 가능 인원 동기화 후 최근 30일 이슈 다시 읽기(`updated >= -30d`) 후 사라진 사람 표시 후 오늘자 일별 계정 목록 저장. `updatedBy` 활동 조회는 부르지 않음 | `services/full_jira.py:run` |
| Smartsheet 전체 | 플랜 사용자(403 이면 대체) 후 공유 이름 후 워크스페이스, 시트 소속 후 보고서 3개 읽기 후 사라진 사람 표시 후 일별 계정 목록 저장 | `services/full_smartsheet.py:run` |
| 증분 Jira | 기준 시각 이후 바뀐 이슈를 JQL `updated >= -<분>m` (기준 시각 이후 경과 분 + 겹침 2분)로 읽어 upsert. 기준 시각 - 2분 이후 만든 이슈의 등록자에게 `Activity` 한 줄 | `services/incremental.py:run_jira`, `jira_activity` |
| 증분 Smartsheet | 보고서 3개(30일 수정 행, 위험, 90일 담당자)를 읽고, 기준 시각 - 2분 이후 수정된 행만 upsert. 수정자(`modifiedAt`)와 작성자(`createdAt`) 에게 `Activity`, 이후 날짜만 | `services/incremental.py:apply_reports`, `report30_activity` |
| upsert | 외부 값을 원본 키 그대로 저장(이슈, 사용자, 프로젝트 / 행, 위험, 담당자). 바뀐 값만 UPDATE | `services/upsert_jira.py:save_issue`, `save_person`, `services/upsert_smartsheet.py` |
| 활동 채우기(fill) | Jira 만. 날짜 하루의 대상 사람 전부(`account_type=atlassian`, active, 살아 있음)에 대해 `issue in updatedBy("<id>", "<날짜>", "<날짜>")` 조회 후 `Activity` 기록(없는 이슈는 upsert). 성공하면 `fill_day` 가 채워진 날로 남아 다시 안 채움 | `services/fill_jira.py:run`, `fill_person` |
| 일별 계정 목록 | 전체 수집이 오늘(KST) 날짜로 `AccountDay` 를 새로 쓰고, 전 저장일과 비교해 `AccountEvent`(removed, added, changed)를 쓴다. 같은 날 재실행은 그날 줄을 지우고 다시 쓴다. 전 저장일이 없으면 변동 없음 | `services/accounts.py:write_day` |
| 활동 기록 | `INSERT ... ON CONFLICT DO NOTHING` (도구, user_key, 항목, 날짜 유일). 고치거나 지우지 않음 | `services/activity.py:record` |

**활동 채우기 날짜 선택** (`services/fill_jira.py:days_to_fill`): [`history_from`, 어제] 중 `kind=fill, status=ok` 회차가 없는 날, 최근 날짜부터. `history_from` 이 없으면(성공 전체 수집 전) 채우지 않는다. 채울 날이 없으면 회차를 만들지 않는다. fill 회차는 정리 대상이 아니다.

**[기획 문서와 다름]** (Smartsheet 전체 수집의 활동 읽기)
기획: 첫 실행(성공 회차 없음)에서만 보고서 1 전체 행을 `ACTIVITY_BACKFILL_DAYS` 하한으로 읽음 / 코드: 전체 수집은 매번 `since=None` 으로 보고서 1 전체를 읽어 활동 하한 `오늘 - N일 00:00 KST` 이후 활동을 다시 넣는다(중복은 유일 제약이 흡수) (`services/full_smartsheet.py:run`, `services/incremental.py:apply_reports`).

**[기획 문서와 다름]** (API 오류 재시도)
기획: 사람 한 명이라도 실패하면 "재시도 3번 뒤" 회차 실패 / 코드: HTTP 429(한도 초과)만 `Retry-After`(없으면 2초, 최대 60초) 후 최대 3번 재시도하고, 그 밖 4xx, 5xx, 시간 초과(30초), 네트워크 오류는 재시도 없이 바로 `ApiCallError` 로 회차 실패 (`services/http.py:Http.send`).

### 1.1 runner (한 회차의 흐름)

`services/runner.py:run_once(now)`:

1. DB advisory lock(키 2112)을 못 잡으면 이번 주기를 통째로 건너뜀(None).
2. `interrupted.close_stale` : 이번 주기 시작 전에 시작된 `running` 회차를 전부 `failed` + "수집기 재시작으로 중단" 으로 닫는다.
3. 도구마다(Jira, Smartsheet) `run_tool` : 설정 오류가 있으면 실패 회차만 남김(§1.2), 아니면 `next_kind` 로 종류를 고르고 한 트랜잭션(`transaction.atomic`)에서 수집한다. 예외는 `ApiCallError`, `ReportShapeError` 면 메시지 그대로, 그 밖이면 "예상 못한 오류: <예외 이름>" 으로 `failed` 기록 후 계속 진행.
4. `run_fill` : 두 도구 회차 뒤 같은 잠금 안에서 Jira 채우기 하루치. 단 Jira 설정 오류이거나 채우기 쉼 중이거나 채울 날이 없으면 안 함. 채우기는 날짜 하나의 트랜잭션.
5. 이번 주기에 성공한 전체 수집이 있으면 `cleanup.cleanup`.
6. lock 해제.

### 1.2 종류 선택 (`services/runner.py:next_kind`, `full_due`, `full_backing_off`)

위에서부터 처음 맞는 것:

| 조건 | 선택 |
|---|---|
| 그 도구에 대기 중인 `CollectRequest`(`run` 이 비어 있음) 있음 | 전체 |
| 전체가 아직 안 필요함 | 증분 |
| 전체가 필요하고 최근 30분 안 전체 실패가 없음 | 전체 |
| 전체가 필요하나 30분 쉼 중, 기준 시각(성공 증분/전체)이 없음 | 이번엔 안 돔 |
| 전체가 필요하나 30분 쉼 중, 기준 시각 있음 | 증분 |

- 전체가 필요한 때(`full_due`) = 기준 시각이 없음(첫 실행), 또는 `COLLECT_DAILY_AT`(KST)이 지났고 오늘 성공한 전체가 아직 없음.
- 쉼에서 제외되는 실패: 설정 없음, 설정 형식 오류, "수집기 재시작으로 중단"(`CONFIG_ERROR_PREFIXES`, `interrupted.exclude_from`).
- 기준 시각 = 그 도구의 가장 늦은 성공(fill 제외) 회차 `started_at` (`services/runner.py:base_time`). fill 은 기준 시각에 영향 없음.
- 채우기 쉼: 최근 30분 안 fill 실패가 있으면 쉼. 단 마지막 관리자 요청 시각이 더 늦으면 그 시각부터만 본다(`services/fill_jira.py:fill_backing_off`).
- 설정 검사(`services/settings_view.py:config_error`): Jira 는 `JIRA_BASE_URL`, `JIRA_EMAIL`, `JIRA_API_TOKEN` 필수, Smartsheet 는 `SMARTSHEET_TOKEN`, `SMARTSHEET_PLAN_ID`, `SMARTSHEET_REPORT_30D`, `SMARTSHEET_REPORT_RISK`, `SMARTSHEET_REPORT_90D` 필수. 형식은 `COLLECT_INTERVAL_SEC`(양의 정수), `COLLECT_DAILY_AT`(`HH:MM`), Smartsheet 는 `SMARTSHEET_WORKSPACES`(쉼표 정수) 도 검사. 문제가 있으면 회차 없이 실패 회차 한 줄만 남기고(같은 오류가 이어지면 그 줄의 `finished_at` 만 갱신), 대기 요청도 그 회차에 연결한다 (`runner.py:record_config_failure`, `config_failure_run`).

### 1.3 collect_request (관리자의 전체 수집 요청)

`services/collect_request.py:accept` (API `POST /api/usage/collect/full/`, `views/collect.py`):

| 상황 | 결과 |
|---|---|
| 그 도구 대기 요청이 이미 있음 | 거절 "이미 요청됨" (`CollectWait`) |
| 전체 수집이 `running` | 거절 "수집 중" |
| 같은 도구의 마지막 요청이 60초 안 | 거절 "N초 뒤 다시 요청" |
| 그 밖 | `CollectRequest` 한 줄 생성(요청자 포함) |

- 도구별 트랜잭션 advisory lock(Jira 2113, Smartsheet 2114)으로 동시 요청을 직렬화(`lock_tool`).
- 전체 회차를 만들 때(`create_run`) 그 도구의 대기 요청 전부에 `run` 을 채운다. 요청은 다음 주기에 반영된다.
- 시스템 관리자 쓰기를 막는 미들웨어가 이 경로만 연다 (`config/settings.py:SYSTEM_ADMIN_WRITABLE_PATHS`).

### 1.4 interrupted, cleanup

| 항목 | 동작 | 근거 |
|---|---|---|
| interrupted | 컨테이너 재시작 등으로 `running` 으로 남은 회차를 다음 주기 시작 때 `failed` + "수집기 재시작으로 중단" 으로 닫음. 이 실패는 30분 쉼에 세지 않음 | `services/interrupted.py` |
| cleanup | 성공 증분 회차 중 7일 지난 것, 회차에 연결되고 그 회차가 끝난 지 7일 지난 `CollectRequest` 삭제. 전체, 실패, fill 회차는 남김 | `services/cleanup.py:cleanup` |

## 2. 스케줄 (어디서 어떻게 도는가)

| 항목 | 내용 | 근거 |
|---|---|---|
| 실행 주체 | cron 이나 외부 스케줄러가 없다. compose 의 `collector` 서비스가 `python manage.py collect --loop` 를 계속 돌린다 | `docker/entrypoint.sh` (`collector)`), `docker-compose.yml` |
| 주기 | `COLLECT_INTERVAL_SEC`(기본 20초). 한 회차가 걸린 시간을 빼고 남은 만큼만 잔다(회차가 길면 바로 다음 회차, 겹쳐 돌지 않음). 값이 틀리면 로그를 남기고 20초로 돎 | `services/runner.py:loop`, `management/commands/collect.py:interval` |
| 주기 안 예외 | 로그만 남기고 다음 주기에 다시 시도(루프는 안 죽음). DB 연결이 끊겼으면 닫고 재연결 | `services/runner.py:loop` |
| 하루 1회 전체 | 별도 타이머가 아니라 매 주기 `full_due` 가 판정: `COLLECT_DAILY_AT`(기본 03:00 KST) 이후 첫 회차 | `services/runner.py:full_due` |
| 시작 | `collector` 는 `migrate --check` 가 통과할 때까지 5초마다 기다린 뒤 시작 | `docker/entrypoint.sh` |
| 한 회차만 수동 | `python manage.py collect --once` : 한 회차 돌고 결과 줄 출력, 실패가 있으면 오류 종료. 잠금을 못 잡으면 "건너뜁니다" | `management/commands/collect.py` |
| 연결 점검 | `python manage.py check_connections` : 읽기 전용으로 Jira, Smartsheet 설정과 보고서 필수 열을 점검(`[통과]` / `[실패]` / `[건너뜀]`) | `management/commands/check_connections.py` |
| 동시 실행 | advisory lock(2112)이 collector 와 `--once` 의 겹침을 막음 | `services/runner.py:try_lock` |

## 3. 실패 · 지연 표시

`services/status.py:tool_state` 가 도구마다(`J`, `S`) 내보내는 값 (대시보드 응답 최상위와 TV 응답의 `J`, `S`):

| 값 | 의미 |
|---|---|
| `at` | 마지막 성공(fill 제외) 회차 시작 시각(ms). 성공이 없으면 null |
| `error` | 성공이 한 번도 없으면 "아직 수집 전입니다", 그 밖 null. 값이 있으면 그 도구 집계가 통째로 빠진다 |
| `stale` | 마지막 종료 회차가 실패이거나 마지막 성공이 300초(`STALE_AFTER`)보다 오래되면 "<Jira 또는 Smartsheet> 갱신 지연: 마지막 성공 HH:MM(KST)" |
| `last_run` | 마지막 회차(fill 제외)의 종류, 상태, 시작, 종료, 오류 한 줄(200자) |
| `fill_error` | Jira 만. 마지막 fill 회차가 실패면 `{error, at}`. 증분, 전체는 정상이므로 `error`, `stale` 에는 안 섞임 |

화면이 보이는 모양:

| 어디 | 모양 |
|---|---|
| 일반 화면 상태 점 | 4상태: 대기(idle), 정상(ok), "갱신 지연"(stale), "수집 전/실패"(error) (`frontend/src/api/dashboard.ts`, `components/StatusDot.tsx`) |
| 일반 화면 수집 패널 | 기준 시각, 마지막 수집(성공, 실패, 진행 중 + 실패 사유), 채우기 실패 한 줄, `stale` 문구 (`components/CollectPanel.tsx`) |
| 일반 화면 안내 줄 | `fill_pending > 0` 이면 "<이름> 활동 채우는 중 · n일 남음" (`pages/overview/NoticeLine.tsx`) |
| 두 도구 모두 `error` | "두 도구 모두 조회 실패" 오류 상자 (`OverviewPage.tsx`, `ActivityPage.tsx`, PDF 도 같음) |
| 한 도구만 `error` | 그 도구 집계, 위험 표, 사람의 그 도구 칸이 비고 나머지 도구는 정상 |
| TV | 도구가 수집 전이면 보드가 "수집 전입니다" 류 대기 문구. 응답을 60초(`staleMs`) 넘게 못 받으면 빨간 띠 "데이터 멈춤 · 마지막 갱신 HH:MM:SS 뒤 60초 넘게 새 데이터를 받지 못했습니다" 와 머리의 점이 빨강. 마지막 화면은 그대로 둠 (`frontend/src/tv/TvPage.tsx`). 20초(`refreshMs`)마다 다시 받음 |
| TV 차단 | 404(꺼짐), 403(사내망 밖)이 오면 이미 띄운 화면도 지우고 안내 문구 |

## 4. 설정 (.env.example 항목 전부)

`cp .env.example .env` 후 `.env` 에만 실제 값을 넣는다(비밀값은 git, 채팅, 문서에 붙이지 않는다). 아래 "코드 기본" 은 변수가 없을 때 `config/settings.py` 가 쓰는 값이다. 컨테이너는 `DJANGO_READ_DOT_ENV=False` 로 `.env` 를 환경변수로만 받는다(`docker-compose.yml`).

| 이름 | .env.example 값 | 코드 기본 | 뜻 |
|---|---|---|---|
| `COMPOSE_PROJECT_NAME` | `jira-smst-dashboard` | (compose 용) | DB 볼륨 이름 `<값>_pgdata` 고정. 폴더 이름이 바뀌어도 빈 DB 로 안 뜨게 함 |
| `POSTGRES_DB` | `dashboard` | 없음(compose 가 DB URL 을 만듦) | DB 이름 |
| `POSTGRES_USER` | `dashboard` | 없음 | DB 사용자 |
| `POSTGRES_PASSWORD` | 빈 값(필수) | 없음 | DB 비밀번호. DB 주소에 들어가므로 영문, 숫자, `-`, `_` 만 |
| `DJANGO_SECRET_KEY` | 빈 값(필수) | 없음(없으면 시작 실패) | Django 비밀 키 |
| `DJANGO_DEBUG` | `False` | `False` | True 면 `sample` 앱이 켜지고 보안 쿠키 설정을 건너뜀 |
| `DJANGO_ALLOWED_HOSTS` | `localhost,127.0.0.1,web` | 빈 목록 | 허용 Host (쉼표) |
| `CSRF_TRUSTED_ORIGINS` | `http://localhost:8080` | 빈 목록 | 브라우저 주소(포트가 `FRONTEND_PORT` 와 같아야 함) |
| `CORS_ALLOWED_ORIGINS` | 빈 값 | 빈 목록 | CORS 허용 출처. 전체 허용은 항상 꺼짐 |
| `DJANGO_NUM_PROXIES` | `1` | DEBUG 에서만 `0`, 운영(DEBUG=False)은 기본값 없이 필수 | 앞단 프록시 수. 클라이언트 IP(로그인 제한, TV 사내망 검사)를 `X-Forwarded-For` 에서 읽는 기준 |
| `DJANGO_SECURE_SSL_REDIRECT` | `False` | `True` (DEBUG=False 일 때) | HTTPS 강제 이동 |
| `DJANGO_COOKIE_SECURE` | `False` | `True` (DEBUG=False 일 때) | 세션, CSRF 쿠키 Secure |
| `DJANGO_HSTS_SECONDS` | `0` | `31536000` (DEBUG=False 일 때) | HSTS 초 |
| `DJANGO_HSTS_PRELOAD` | `False` | `False` | HSTS preload |
| `NO_PAGE_MAX_ROWS` | `1000` | `1000` | 페이지 없는 목록의 최대 행 수 |
| `DJANGO_SUPERUSER_USERNAME` | 빈 값 | 없음 | 첫 시스템 관리자 아이디. 아이디와 비밀번호가 둘 다 있고 계정이 없을 때만 `web` 시작 때 생성(만든 뒤 비워도 됨) |
| `DJANGO_SUPERUSER_EMAIL` | 빈 값 | 없음 | 위 관리자 이메일 |
| `DJANGO_SUPERUSER_PASSWORD` | 빈 값 | 없음 | 위 관리자 비밀번호(12자 이상, 문자 종류 혼합) |
| `JIRA_BASE_URL` | 빈 값 | 빈 문자열 | Jira 사이트 주소. 수집 필수 |
| `JIRA_SITE_LABEL` | 빈 값 | 빈 문자열 | 화면에 보일 사이트 이름. 비우면 주소의 첫 호스트 조각(`api.atlassian.com` 주소를 쓰면 필수로 적을 것) |
| `JIRA_EMAIL` | 빈 값 | 빈 문자열 | 수집 전용 Jira 계정. 수집 필수 |
| `JIRA_API_TOKEN` | 빈 값 | 빈 문자열 | 위 계정 토큰. 수집 필수 |
| `SMARTSHEET_TOKEN` | 빈 값 | 빈 문자열 | Smartsheet 토큰. 수집 필수 |
| `SMARTSHEET_PLAN_ID` | 빈 값 | 빈 문자열 | 플랜 ID(플랜 사용자 조회). 수집 필수 |
| `SMARTSHEET_PLAN_LABEL` | 빈 값 | 빈 문자열 | 화면에 보일 플랜 이름 |
| `SMARTSHEET_REPORT_30D` | 빈 값 | 빈 문자열 | 30일 수정 행 보고서 ID. 수집 필수 |
| `SMARTSHEET_REPORT_RISK` | 빈 값 | 빈 문자열 | 위험 보고서 ID. 수집 필수 |
| `SMARTSHEET_REPORT_90D` | 빈 값 | 빈 문자열 | 90일 담당자 보고서 ID. 수집 필수 |
| `SMARTSHEET_WORKSPACES` | 빈 값 | 빈 문자열 | 워크스페이스 ID 쉼표 목록. 시트 소속, 이름 최신화, 단계 비교의 워크스페이스 단계. 비우면 모든 시트가 "기타" |
| `GOOGLE_CLIENT_ID` | 빈 값 | 빈 문자열 | Google 로그인. 비우면 "준비 중". 프론트엔드 빌드 인자이므로 바꾸면 화면을 다시 빌드 |
| `GOOGLE_ALLOWED_DOMAIN` | 빈 값 | 빈 문자열 | 허용 회사 도메인 |
| `COLLECT_INTERVAL_SEC` | `20` | `20` | 수집 주기(초, 양의 정수) |
| `COLLECT_DAILY_AT` | `03:00` | `03:00` | 하루 1회 전체 수집 시각, KST, `HH:MM` 두 자리 |
| `ACTIVITY_BACKFILL_DAYS` | 빈 값 | `30` | 활동을 거슬러 채우는 일수(1 이상 정수, 아니면 시작 오류) |
| `FRONTEND_PORT` | `8080` | (compose 기본 8080) | 화면(nginx) 포트 |
| `WEB_PORT` | `8000` | (compose 기본 8000) | `web` 포트. `127.0.0.1` 에만 열림 |
| `DASHBOARD_MAX_DAYS` | 빈 값 | `365` | 조회 기간 최대 일수(1 이상 정수) |
| `TV_ENABLED` | `True` | `True` | False 면 `/tv`, `/api/usage/tv/` 404 와 "TV" 단추 숨김 |
| `TV_ALLOWED_NETS` | 빈 값 | `10.0.0.0/8,172.16.0.0/12,192.168.0.0/16,127.0.0.0/8` | TV 를 열어 줄 사내망 CIDR(쉼표). 틀린 CIDR 은 시작 오류 |
| `TV_SHOW_MONEY` | `False` | `False` | True 이고 두 단가가 다 있을 때만 TV 에 금액(개념 문서 §4) |
| `TV_SEAT_PRICE_JIRA` | 빈 값 | 없음(None) | Jira 좌석 월 단가(원, 양의 정수) |
| `TV_SEAT_PRICE_SMARTSHEET` | 빈 값 | 없음(None) | Smartsheet 좌석 월 단가(원, 양의 정수) |

- `.env.example` 과 코드 기본이 다른 것(`DJANGO_SECURE_SSL_REDIRECT`, `DJANGO_COOKIE_SECURE`, `DJANGO_HSTS_SECONDS`)은 예시가 HTTP 로컬 시험용 값이고, 변수를 아예 지우면 운영 기본(강제)이 적용된다.
- 설정이 비었거나 형식이 틀려도 수집기는 멈추지 않는다. 그 도구 회차를 "설정 없음: <키>" 또는 "설정 형식 오류: <키>" 로 실패 기록하고 화면에 실패로 보인다(값은 남기지 않음).

## 5. docker compose 서비스 (`docker-compose.yml`)

| 서비스 | 이미지 / 빌드 | 하는 일 | 포트 | 비고 |
|---|---|---|---|---|
| `db` | `postgres:16` | PostgreSQL. 볼륨 `pgdata` | 없음 | healthcheck `pg_isready` 5초 간격, `restart: unless-stopped` |
| `web` | `./backend` 빌드, command `web` | 시작 때 `migrate`, `createcachetable`, 첫 관리자 생성, `collectstatic` 후 gunicorn(작업자 3, 타임아웃 60초) | `127.0.0.1:${WEB_PORT:-8000}` -> 8000 | `db` healthy 후 시작. healthcheck `docker/healthcheck.py`(8000 연결, 10초 간격, 시작 유예 30초) |
| `collector` | `./backend` 빌드, command `collector` | `manage.py collect --loop` | 없음 | `db` healthy 후 시작. 마이그레이션이 끝날 때까지 대기 |
| `frontend` | `./frontend` 빌드(인자 `VITE_GOOGLE_CLIENT_ID`) | nginx + React, `/api` 와 `/users` 를 `web` 으로 넘김 | `${FRONTEND_PORT:-8080}` -> 80 | `web` healthy 후 시작 |

- `web`, `collector` 모두 `env_file: .env`, DB 주소는 compose 가 `POSTGRES_*` 로 조립.
- 볼륨 `pgdata` 하나. 이름은 `COMPOSE_PROJECT_NAME` 이 정함.

## 6. 배포와 되돌리는 길

운영 배포 단위: zip `jira-smst-dashboard-v0.0.4-server.zip` (= 앱 코드 `45ca81e`). 같은 내용의 `jira-smst-dashboard-v0.0.4-server-old.zip` 을 보관한다. 둘 다 `development/source/` 아래. 두 파일은 바이트까지 같고 zip 주석 커밋도 `45ca81e` 로 같다(2026-12-21 확인). 풀어서 HEAD 와 비교하면 시험 밖 파일 차이 없음.

v0.0.4 의 `45ca81e` 로 되돌리기(저장소 HEAD 와 앱 코드가 같으므로 마이그레이션 없음, 마이그레이션은 0004 까지 그대로):

1. 운영 서버의 코드 폴더를 보관한 zip 을 푼 내용으로 바꾼다. `.env` 는 그대로 둔다(새 폴더에 풀면 옛 `.env` 를 복사한다. `COMPOSE_PROJECT_NAME` 이 같아야 같은 DB 볼륨을 쓴다).
2. `docker compose up -d --build`
3. `docker compose down -v` 는 쓰지 않는다(DB 볼륨 삭제).

v0.0.3 으로 되돌리기: `docs/run.md` 13절. 요약하면 TV 끄기(`TV_ENABLED=False`), `collector` 중지 후 `migrate usage 0003`(계정 변동의 changed 줄 삭제와 제약 복원), v0.0.3 코드 교체 후 `up -d --build`. 코드를 먼저 되돌리면 0004 를 거꾸로 돌릴 수 없으므로 순서를 지킨다.

기타(`docs/run.md`): TV 앞에 프록시가 하나 더 있으면 `DJANGO_NUM_PROXIES` 를 늘린다(안 늘리면 사내망 검사가 프록시 내부 IP 만 봄). 로컬 DB 초기화(`down -v`)는 운영 DB 에 쓰지 않는다. 불변식 검사는 시험(`manage.py test usage.tests.test_integrity`)으로만 돈다.
