# 3. 화면 - TV 모드 (as-built, 코드 `45ca81e` 기준)

코드에서 읽은 동작이다. 기획과 다른 자리에는 문서 다름 표지를 붙인다. 확인하지 못한 것은 「확인 못 함」.

## 3.1 주소와 접근

| 항목 | 동작 | 코드 |
|---|---|---|
| 화면 주소 | `/tv`. 로그인 보호 밖(`AuthProvider` · `RequireViewer` 바깥 최상위 라우트) | `frontend/src/router.tsx:routes` |
| 데이터 주소 | `GET /api/usage/tv/` 하나로 보드 6장 + 합본 데이터를 모두 받는다 | `backend/usage/urls.py`, `frontend/src/api/tv.ts:fetchTv` |
| 로그인 | 없음. `authentication_classes = []` | `backend/usage/views/tv.py:TvView` |
| 켜고 끄기 | 설정 `TV_ENABLED`(기본 True). 꺼지면 API 404 → 화면 「찾을 수 없음 / TV 화면이 꺼져 있거나 없는 주소입니다」 | `backend/usage/roles.py:TvEnabled`, `TvPage.tsx:failure` |
| 망 제한 | 설정 `TV_ALLOWED_NETS`(CIDR 쉼표 목록, 기본 10.0.0.0/8 · 172.16.0.0/12 · 192.168.0.0/16 · 127.0.0.0/8). 목록 밖이면 API 403 → 화면 「TV 화면은 회사 네트워크에서만 열립니다」 | `backend/config/settings.py`, `roles.py:TvNetworkOnly` |
| 클라이언트 IP | `NUM_PROXIES` 가 0 이 아니면 DRF `get_ident`(X-Forwarded-For 기준), 0 이면 `REMOTE_ADDR`. `NUM_PROXIES` = 설정 `DJANGO_NUM_PROXIES`(DEBUG 아니면 필수) | `roles.py:client_ip` |
| 이미 열린 화면 | 데이터를 받은 뒤 403/404 를 받으면 데이터를 버리고 안내 문구로 바꾼다 | `TvPage.tsx:shutOut` |
| 응답 가림 | 이름 가림은 서버에서 한다(3.6). 이메일은 응답에 없다 | `backend/usage/services/tv.py:mask` |

## 3.2 주소 매개변수

`frontend/src/tv/params.ts:parseTvParams`. 잘못된 값은 화면에 안 띄우고 콘솔 경고(`console.warn`)만 낸다.

| 매개변수 | 값 | 동작 |
|---|---|---|
| `board` | 1~6 | 그 보드 한 장 고정. 순환 없음, ← → 도 무시. 1~6 이 아니면 경고 + 순환 |
| `boards` | 예 `1,3,5` | 순환 대상과 순서. 1~6 밖의 값은 뺀다. 유효한 값이 없으면 1~6 전부 |
| `interval` | 초(5 이상 숫자) | 순환 간격. 기본 30초. 5 미만이나 숫자가 아니면 30초 + 경고 |
| `view` | `all` | 합본으로 시작. 그 밖의 값은 순환 |
| `fit` | `fill` | 무대를 꽉 채움(3.5). 그 밖의 값은 letterbox |

## 3.3 화면 틀과 조작

| 항목 | 동작 | 코드 |
|---|---|---|
| 머리 | 「Jira · Smartsheet 사용 현황 / 최근 30일 · 직전 30일과 비교」, 오른쪽에 「순환 / 합본」 단추 · 「웹 화면」 단추 · 「갱신 HH:mm:ss」(초록 점, 멈추면 빨강) · 시계(KST) | `TvPage.tsx:TvPage` |
| 바닥(순환) | 보드 점 6개 · 다음 보드까지 진행 막대 · 「순환 n / m 보드 이름」(멈춤이면 「· 멈춤」, 고정이면 「· 고정」) · 키 안내 | `TvPage.tsx:TvPage` |
| 바닥(합본) | 「합본 · 한 화면 대시보드 · 20초 갱신」 + 키 안내 | 같음 |
| 키 | ← → 이전 · 다음 / 스페이스 멈춤 · 재개 / F 전체 화면 / A 순환 ↔ 합본 / W 웹 화면(`/`) | `TvPage.tsx:TvPage`(onKey) |
| 순환 간격 | 기본 30초(`DEFAULT_INTERVAL_S`). 250ms 마다 경과를 세고 간격이 차면 다음 보드(6 다음은 1). 멈추면 경과를 유지했다 이어간다. 보드를 손으로 넘기거나 모드를 바꾸면 경과를 0 으로 | `TvPage.tsx:TvPage`, `params.ts:DEFAULT_INTERVAL_S` |
| 합본에서 | 순환 정지(진행 막대 없음) | 같음 |
| 데이터 갱신 | 20초마다 `/api/usage/tv/` 다시 받음(`refetchInterval`, 뒤 탭에서도, 창 포커스로는 안 받음). 재시도 없음(`retry: false`) | `api/tv.ts:TV_REFRESH_MS`, `useTv` |
| 움직임 | 보드 전환 fade, 막대 자라남. OS 「움직임 줄이기」 이면 모두 끔(바꾸면 즉시 따라감) | `hooks.ts:useReducedMotion`, `tv.css` |
| 테마 | 어두운 TV 팔레트 하나(`palette.tv`: 바깥 `#0B0F19`, 무대 `#111827`, 카드 `#1F2937`, 글자 `#F3F4F6`). 일반 모드 테마(밝음 · 어두움)와 무관 | `tv/theme.ts`, `styles/tokens.ts` |
| 글꼴 크기 | 순환: 라벨 28 · 본문 32 · 제목 36 · 큰 숫자 96. 합본: 라벨 22 · 본문 24 · 제목 28 · 큰 숫자 60(무대 px) | `styles/tokens.ts:tv` |

## 3.4 보드 6장 + 합본

모든 값은 `GET /api/usage/tv/` 응답 필드다. 응답 칸 정의는 `backend/usage/serializers/tv.py:TvResponse`, 만드는 곳은 `backend/usage/services/tv.py:build`. 기간은 최근 30일 고정(`TV_DAYS = 30`), 직전 30일과 비교. 줄임말: `tools.*` = `tools.jira` · `tools.smartsheet`.

보드 이름은 순서대로 계정 현황 · 사용량 현황 · 변동 현황 · 돈 · 개인별 현황 · 회수 목록. 4번은 금액 설정이 꺼져 있으면 「좌석 정리」(`TvPage.tsx:boardName`).

### 보드 1 계정 현황 (`boards/AccountsBoard.tsx`)

| 칸 | 보이는 것 | 응답 필드 | 화면 계산 |
|---|---|---|---|
| 두 도구 사용률 | 도넛(Jira 사용 · Smartsheet 사용 · 미사용), 가운데 %, 「사용 / 좌석 사용」, 범례 | `total`(없으면 있는 도구 하나의 `tools.*`) `.used_rate · used · accounts · unused`, `tools.*.used` | 도넛 조각 값만 |
| 도구별 좌석 구성 | 도구마다 게이지(사용률) · 사용 · 미사용 · 좌석 숫자 · 사용/미사용 띠 · 직전 30일 증감(▲▼ n명, 0 이면 「같음」), `accounts_note` 있으면 경고색 글 | `tools.*.used_rate · used · unused · accounts · prev.used · prev.unused · accounts_note` | 증감 = 현재 - `prev`(사용 · 미사용만, 좌석은 증감 없음) |
| 월별 좌석 수 | 면적 그래프(도구마다 한 선, 6개월). 점이 하나뿐이면 그래프 대신 그 달 값 + 월 이름(+ `since.months` 문구) | `tools.*.seat_months`, `since.months` | 값 하나만 남았는지 판정 |
| 도구가 없을 때 | 해당 도구 칸 「수집 전 · 첫 수집이 끝나면 채워집니다」, 둘 다 없으면 「두 도구 모두 수집 전입니다」 | `tools.*` = null | - |

### 보드 2 사용량 현황 (`boards/UsageBoard.tsx`)

| 칸 | 보이는 것 | 응답 필드 | 화면 계산 |
|---|---|---|---|
| 숫자 카드 넷 | 활동 건수 · Jira 티켓 · Smartsheet 행 · 1인당 활동(건), 각 ▲▼ 증감 + 30일 추세선(1인당은 추세선 없음) | `total.items · per_person · prev`, `tools.*.items · prev.items · daily` | 증감 = 현재 - 직전. 활동 건수 추세선 = 두 도구 `daily` 를 날짜별로 더함(`UsageBoard.tsx:dailyTotals`) |
| 일별 활동 | 30일 면적 그래프(도구마다 한 선) + 범례, x축 눈금은 7일마다와 마지막 날 | `tools.*.daily` | 눈금 고르기(`dayTicks`) |
| 많이 쓰는 곳 상위 5 | 가로 막대(도구 색), 프로젝트 · 시트 이름 | `tools.*.top`(도구마다 최대 5) | 두 도구 것을 합쳐 값 내림차순 5개(`topRows`) |
| 비어 있을 때 | 카드 증감 자리 「수집 전」, 그래프 「두 도구 모두 수집 전입니다」, 상위 5 「최근 30일 활동이 없습니다」 | - | - |

### 보드 3 변동 현황 (`boards/EventsBoard.tsx`, `EventFlow.tsx`)

| 칸 | 보이는 것 | 응답 필드 | 화면 계산 |
|---|---|---|---|
| 숫자 카드 셋 | 생성 · 수정 · 삭제 건수, 증감(색 없음, 중립) | `events.totals`, `events.prev` | 증감 = 현재 - 직전 |
| 계정 업무 흐름 | 리본 그림: 생성 → 활성 계정(풀) → 수정 / 삭제, 리본 굵기 = 건수(0 은 최소 굵기), 단계마다 도구별 숫자 | `events.totals`, `events.by_tool`, 풀 = `total.accounts`(없으면 도구 하나의 `accounts`) | 리본 굵기 비례 |
| 최근 변동 | 최근 5건(날짜 · 도구 · 종류 · 가린 이름 · 사유) | `events.recent` | 사유는 한글로 바꿔 표시(`format.reasonKo`) |
| 날짜별 변동 | 30일 색 칸 쌓기(초록 생성 · 노랑 수정 · 빨강 삭제), 시작 · 가운데 · 끝 날짜 | `events.daily` | 칸 높이 |
| 비어 있을 때 | 변동 없음 「최근 30일 변동이 없습니다」. 기록 시작이 늦으면 「기록 시작 MM-DD · MM-DD 부터 보입니다」 | `since.events` | 문구를 띄울지 판정(`since > period.from`) |

수정(`changed`) 건수는 응답에 있으나 어떤 도구에서 나오는지는 코드로 확인하지 않았다(확인 못 함).

### 보드 4 돈 / 좌석 정리 (`boards/MoneyBoard.tsx`)

금액 표시 규칙(서버): 설정 `TV_SHOW_MONEY` 가 True **이고** `TV_SEAT_PRICE_JIRA` · `TV_SEAT_PRICE_SMARTSHEET` 가 둘 다 있을 때만 `money` 를 채운다. 아니면 `money = null` 이고 화면은 「좌석 정리」(`services/tv.py:prices`, `money_view`). 기본값은 꺼짐.

| 상태 | 칸 | 보이는 것 | 응답 필드 |
|---|---|---|---|
| 금액 켜짐 | 숫자 카드 넷 | 지금 새는 돈 / 월 · 아낀 돈 누적 · 1년이면 · 새로 안 산 돈, 「설정한 단가 기준」 표지 | `money.leaking · saved_total · annual · not_bought` |
| 금액 켜짐 | 폭포 그림 | 좌석 비용 → -새는 돈 → +아낀 돈 → +안 산 좌석 → 결과 | `money.seat_cost · leaking · saved · not_bought · waterfall_end` |
| 금액 켜짐 | 월별 좌석 비용 | 막대(단위 만원), 점 하나뿐이면 값 하나 + 월 | `money.months` |
| 꺼짐 | 숫자 카드 넷 | 미사용 좌석 · 해제한 좌석 누적 · 새로 안 산 좌석 · 지금 좌석(개) | `seats.total`(없으면 `seats.jira`/`seats.smartsheet` 합) `.unused · freed_total · reused · seats` |
| 꺼짐 | 좌석 폭포 | 좌석 → -미사용 → +해제 → +안 산 좌석 | `seats.total.seats · unused · freed · reused` |
| 꺼짐 | 월별 좌석 수 | 막대 | `tools.*.seat_months` 합 |

- 금액 정의(서버): 좌석 비용 = 좌석 수 x 단가, 새는 돈 = 미사용 x 단가, 아낀 돈 = 해제 x 단가, 안 산 좌석 = 재사용 x 단가, 1년이면 = 누적 해제 x 단가 x 12, 폭포 결과 = 비용 - 새는 돈 + 아낀 돈 + 안 산 좌석. 값 하나라도 null 이면 그 합은 null(`services/tv.py:priced`, `money_view`).
- 표시 형식(`theme.ts:won`): 100만 이상은 「n만원」(만 단위 반올림), 1만 이상은 소수 한 자리 「n.n만원」, 그 미만은 「n원」, null 은 「-」. 월별 막대는 만원 단위 정수(`MoneyBoard.tsx:manwon`).
- 폭포 막대 값이 null 이면 「-」, 기록 시작이 늦으면 「MM-DD 부터」(`since.reclaim`).

### 보드 5 개인별 현황 (`boards/PersonsBoard.tsx`)

| 칸 | 보이는 것 | 응답 필드 | 화면 계산 |
|---|---|---|---|
| 숫자 카드 | 사용 · 미사용 · 검토 대상(90일 넘게, 미사용 중 91일 이상) 명 수 + 사용 비율 도넛 | `persons.used · unused · review · used_rate` | 없음(null 이면 「-」) |
| 사람 표 | 7줄: 가린 이름 · Jira 상태(사용/미사용/계정 없음) · 최근 활동(「n일 전」) · 활동 티켓 · Smartsheet 같은 셋. 「맡은 프로젝트」 열 없음 | `persons.rows`(서버가 7줄로 자름, 미사용인 사람이 앞) | 최근 활동 = `tv.today` 와 `last` 의 차(`format.daysAgo`) |
| 바닥 줄 | 「미사용인 사람이 위로 · 전체 n명 중 7명 · 전체 목록은 로그인 화면에서」 | `persons.used + unused` | 합 |
| 비어 있을 때 | 「아직 사람 기록이 없습니다」 | `persons.rows` = [] | - |

서버 계산(`services/tv.py:persons_view`): 사용 = 두 도구 중 하나라도 `used`. 미사용 기간 구간(`idle_bins`)은 사용하지 않는 사람의 두 도구 중 늦은 `last` 로 오늘과의 차를 구해 1-30 · 31-60 · 61-90 · 90+ · none 으로 나눈다. `review` = `idle_bins["90+"]`.

### 보드 6 회수 목록 (`boards/ReclaimBoard.tsx`)

| 칸 | 보이는 것 | 응답 필드 | 화면 계산 |
|---|---|---|---|
| 숫자 카드 넷 | 회수 대상(직전 30일 미사용) · 회수(지금 좌석 목록에 없음) · 남은 대상 · 회수율 %. 회수율 카드에 월별 추세선 | `reclaim_total.target · reclaimed · remaining · rate`, `tools.*.reclaimed_months` | 추세선 = 두 도구 월별 값 합(null 은 0) |
| 흐름 막대 | 회수 대상 한 줄 → 회수(초록) · 남은 대상(빨강) · 신규(파랑), 길이 = 사람 수 | `reclaim_total.target · reclaimed · remaining · new` | 길이 비례 |
| 월별 회수 | 막대(두 도구 합), 점 하나뿐이면 값 하나 + 월 | `tools.*.reclaimed_months` | 합 |
| 회수된 계정 | 최근 5건(날짜 · 도구 · 가린 이름 · 사유) | `reclaimed_list`(서버가 가림 + 날짜 내림차순, 날짜 없는 것은 뒤) | 사유 한글 변환 |
| 비어 있을 때 | 큰 숫자 칸은 「-」 + 설명줄 「MM-DD 부터 보입니다」(추세선 · 배지 없음). 그림 칸은 「기록 시작 MM-DD · MM-DD 부터 보입니다」, 날짜가 없으면 「직전 30일 기록이 쌓이면 보입니다」 | `since.reclaim` | - |

`reclaim_total` 의 각 값은 두 도구 중 하나라도 null 이면 null(`services/reclaim.py:reclaim_total`). `rate` = 회수 / 회수 대상, 반올림(`services/tv.py:percent`).

월별 회수 값(`reclaimed_months`): 그 달에 도구의 `account_event(removed)` 줄 수 전부(이번 달은 오늘까지). 활동 유무를 따지지 않는다(`services/tv.py:month_series`). **[기획 문서와 다름]**
기획: 직전 30일 활동 0 인 계정만 센다(f7 규칙 8, 2026-12-21 되돌림 뒤 「다음 버전 후보」) / 코드: 빠진 계정 전부(쓰다가 빠진 계정 포함). 그래서 큰 숫자 「회수」와 월별 막대 합이 다를 수 있다(verify 물음 7).

### 합본 (`?view=all`, `boards/AllView.tsx`)

12열 x 2줄 격자. 윗줄 4 · 5 · 3열(칸 1 · 2 · 4), 아랫줄 5 · 4 · 3열(칸 3 · 6 · 5). 칸 번호는 보드 번호와 같고 아래 표는 번호순이다. 값은 위 보드와 같은 응답 필드이고 따로 합산하지 않는다.

| 칸(열) | 내용 | 비고 |
|---|---|---|
| 1 계정 현황(4) | 큰 도넛(사용률) + 도구별 게이지 · 사용 · 미사용 · 좌석, 바닥 「미사용 n좌석 · 사용 ▲▼ n명 / 직전과 같음」 | 보드 1 의 월별 그래프 없음 |
| 2 사용량(5) | 숫자 셋(활동 건수 · Jira 티켓 · Smartsheet 행) 3열 격자 + 증감 + 일별 면적 그래프. 제목 옆 「1인당 n건 · 최근 30일」 | 숫자 크기는 칸 폭에 맞춰 32~60px로 줄어듦(`tv.css:.tv-usage-number`) |
| 3 변동 현황(5) | 업무 흐름 리본(도구별 숫자 없음) | 기록 시작이 늦으면 아래 한 줄 문구 |
| 4 돈(3) | 금액 켜짐: 새는 돈 · 아낀 돈 누적(1년이면 n) + 월별 비용 막대. 꺼짐: 「좌석 정리」 미사용 좌석 · 해제 누적 + 월별 좌석 수 | 보드 4 와 같은 켜짐 규칙 |
| 5 개인별(3) | 사용 · 미사용 · 검토 대상 90일+ + 사용/미사용 띠 + 미사용 기간 분포 막대 5개 | 분포 라벨은 「1~30 · 31~60 · 61~90 · 90+ · 없음」, 90+ 막대는 `since.review` 미래면 비움 + 「90일+ 는 MM-DD 부터」 |
| 6 회수 목록(4) | 회수 · 남은 대상 · 신규 숫자 + 회수 대상/회수/남은 막대 + 월별 회수 | 회수 칸 라벨 「회수율 n%」. 값이 null 이고 `since.reclaim` 이 있으면 숫자 자리 「-」 |

합본 개인별 칸의 숫자 셋은 가로 나열(flex)이고 3열 격자가 아니다. **[기획 문서와 다름]**
기획: 사용 · 미사용 · 검토 대상 셋도 3열 고정 격자(f7 규칙 15 검증 후속, 되돌림 뒤 「다음 버전 후보」) / 코드: `Big` 셋을 flex 로 나열(`AllView.tsx:Persons`).

합본 미사용 기간 분포의 넷째 라벨은 「90+」다. **[기획 문서와 다름]**
기획: 축 이름표 「90일+」(f7 검증 후속, 「90+」 는 쓰지 않는다) / 코드: `BIN_LABEL` 이 「90+」(`AllView.tsx`). 다섯째 막대는 「없음」(개요는 「기록 전」)이며 기획도 그대로 두기로 했다.

## 3.5 무대 크기 (letterbox)

| 항목 | 동작 | 코드 |
|---|---|---|
| 무대 | 1920 x 1080(16:9) 고정 크기. 안쪽 48px 여백(`SAFE`) | `theme.ts`, `TvPage.tsx:Stage` |
| 기본(letterbox) | `scale = min(창 폭/1920, 창 높이/1080)`, 가운데 정렬. 남는 자리는 바깥색 `#0B0F19` | `hooks.ts:useStageScale` |
| `fit=fill` | `scale = max(...)`. 무대가 창보다 커져 한쪽(보통 위아래)이 잘린다. 바깥 틀이 `overflow: hidden` | 같음 |
| 크기 바꾸기 | 창 크기가 바뀌면 `resize` 로 다시 계산 | 같음 |
| 글자 | 무대 안 고정 px 이고 배율로 같이 커지고 줄어든다 | - |

## 3.6 이름 가림 (서버)

`backend/usage/services/tv.py:mask`. 이름 원문과 이메일은 응답에 나오지 않는다(`recent`, `reclaimed_list`, `persons.rows`).

| 이름 | 결과 |
|---|---|
| 비었거나 첫 글자가 글자가 아님(`_`, 숫자) | 「이름 없음」 |
| 첫 글자가 대소문자 없는 글자(한글 · 한자 · 가나) | 첫 글자 + 「○○」(예 `홍길동` → `홍○○`) |
| 그 밖(영문) | 앞 두 글자 대문자 + 「***」(예 `hong.gd` → `HO***`) |
| 영문이고 둘째 글자가 글자가 아님(`a@x`) | 첫 글자 대문자 + 「***」(`A***`) |

프로젝트 · 스페이스 · 시트 이름은 가리지 않는다(보드 2 상위 5). 긴 이름은 보드 2 에서 한 줄 + 말줄임이다(`charts.tsx:HBars`, verify 물음 8 의 답).

## 3.7 비어 있거나 실패한 데이터

| 상황 | 화면 | 코드 |
|---|---|---|
| 첫 응답 전 | 「불러오는 중」 | `TvPage.tsx:TvPage` |
| 첫 응답 실패(네트워크 · 서버 오류) | 「데이터를 받지 못했습니다」 + 오류 문장 + 「20초마다 다시 시도합니다」. 머리 단추 · 바닥은 숨김 | `TvPage.tsx:failure` |
| 404 / 403 | 3.1 의 문구 | 같음 |
| 받은 뒤 갱신 실패 | 마지막 데이터를 그대로 보여준다. 마지막 성공 뒤 60초가 지나면 위에 빨간 띠 「데이터 멈춤 · 마지막 갱신 HH:mm:ss 뒤 60초 넘게 새 데이터를 받지 못했습니다」 + 머리 점이 빨강. 다시 받으면 사라진다 | `TvPage.tsx:StaleBand`, `STALE_AFTER_MS` |
| 도구 하나 없음(`tools.*` = null) | 그 도구 칸만 「수집 전」, 합계는 남은 도구만 | 3.4 |
| 값이 null | 큰 숫자 「-」. 기록 시작이 늦어 곧 채워질 자리는 `since` 날짜 문구(3.8) | `theme.ts:fmt`, `parts.tsx` |

## 3.8 `since` 문구

서버가 `since.months · events · reclaim · review` 에 `{from, since}` 를 준다(`services/tv.py:since_view`). 화면은 `since` 가 기준일보다 뒤일 때만 「기록 시작 MM-DD · MM-DD 부터 보입니다」(그림 칸) 또는 「MM-DD 부터 보입니다」(큰 숫자 칸)를 띄운다(`parts.tsx:monthsPending · eventsPending · reviewPending · sinceText`).

| 칸 | from | since |
|---|---|---|
| months | 계정 목록 저장 시작일(두 도구 중 늦은 것) | from 다음 달 1일 |
| events | 같음 | from + 1일 |
| reclaim | 같음 | 회수 note 의 날짜(셀 수 없는 도구 중 늦은 것) |
| review | 활동 기록 시작일 `history_from`(두 도구 중 늦은 것) | from + 90일 |

reclaim 날짜가 오해를 부를 수 있는 점은 [5-known-limits.md](5-known-limits.md) (f).
