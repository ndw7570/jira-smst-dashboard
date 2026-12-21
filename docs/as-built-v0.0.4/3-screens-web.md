# 3. 웹 화면 (as-built, v0.0.4 앱 코드 45ca81e)

코드에서 읽은 동작만 적는다. 경로는 모두 `frontend/src/` 기준. 기획 문서와 다른 자리는 `**[기획 문서와 다름]**` 로 표시한다. TV(`/tv`)는 이 문서 범위 밖이다.

## 0. 공통

### 0.1 경로 (`router.tsx`)

| 경로 | 화면 | 보호 |
|---|---|---|
| `/tv` | TvPage | 로그인 틀(AuthProvider) 밖 |
| `/login` | 로그인 | 없음 |
| `/password` | 비밀번호 바꾸기 | 화면 안에서 세션 없으면 `/login` |
| `/` | 개요 | RequireViewer |
| `/people` | 사람별 현황 | RequireViewer |
| `/projects` | 프로젝트별 현황 | RequireViewer |
| `/activity` | 활용 현황 | RequireViewer |
| `/criteria` | 판단 기준 | RequireViewer |
| `/accounts` | 계정 관리 | RequireViewer (탭은 관리자 이상에게만 보임) |
| 그 밖 | `/` 로 replace 이동 | - |

수집 관리는 별도 경로가 없다. 개요 맨 아래 수집 상태 카드의 `⋯` 메뉴다(6절).

### 0.2 앱 틀 (`components/AppShell.tsx`, `TopBar.tsx`)

- 위 막대: `INTERX`(640px 이상에서만) · 제목 「Jira · Smartsheet 사용률 현황」 · 오른쪽 상태 점 + 「기준 MM-DD HH:mm」(두 도구 `at` 중 이른 값, 없으면 `-`) · 새로고침 · PDF 저장 · TV(응답 `tv_enabled === true` 일 때만) · 테마 ◐ · 사용자 이름 메뉴(비밀번호 바꾸기 · 로그아웃).
- 상태 점 문구: 정상 · 갱신 지연 · 수집 전/실패(`api/dashboard.ts` `dotState`). 둘 중 하나라도 `error` 면 오류, `stale` 이면 지연.
- 탭 줄: 개요 · 사람별 현황 · 프로젝트별 현황 · 활용 현황 · 판단 기준, 관리자 이상(`admin`, `master`)이면 계정 관리 추가(`tabs.ts`, `auth/useMe.ts` `useIsAdmin`).
- 조회 기간 컨트롤은 판단 기준 · 계정 관리를 뺀 탭에서만 보인다(`tabs.ts` `showsPeriod`).
- 좌우 여백 `px-6`(24px), 가운데 고정 폭 없음(가로 100%).
- 모바일: 640px 미만(`useLayout.ts` `(min-width: 640px)` 의 반대)이면 새로고침 · PDF · TV · 테마 · 사용자 이름 · 계정 메뉴가 `⋯`(aria 「더보기」) 한 메뉴로 접힌다. 탭 줄은 `overflow-x-auto` 가로 스크롤(`components/ui/TabNavigation.tsx`).

### 0.3 조회 기간 (`period/*`)

| 항목 | 동작 |
|---|---|
| 저장 자리 | URL `?from=YYYY-MM-DD&to=YYYY-MM-DD` (`period/usePeriod.ts`) |
| 둘 다 없음 | 최근 30일(오늘 KST 포함, 시작 = 오늘 - 29) |
| 하나만 있음 | 없는 쪽은 빈 문자열로 두고 API 요청에서 그 파라미터를 뺀다(서버는 「from · to 를 함께 주세요」 오류로 거절, `services/period.py:parse_period`) |
| 단추 | `7일` · `30일` · `기간 선택`. 값이 종료일 = 오늘이고 길이가 7 또는 30이면 그 단추가 눌린 모양, 아니면 `기간 선택` + 옆에 `MM.DD - MM.DD` |
| 「오늘」 | KST(`todayKst`, UTC+9 계산). 새로고침 단추가 `refreshToday()` 로 다시 읽는다 |
| 자정 넘김 | `usePresetFollowsToday`: 오늘이 바뀌면 이전 오늘 기준 7 · 30일 범위였던 URL 값을 새 오늘 기준으로 replace 로 옮긴다 |
| 직접 선택 | 팝오버: 시작일 · 종료일 입력 칸(YYYY-MM-DD) + 달력(`react-day-picker`, 월요일 시작, 한국어). 달력에서 첫 클릭 = 시작, 둘째 = 종료(시작보다 앞 날짜면 새 시작). 「적용」 · 「취소」 |
| 검증 (`period.ts` `validRange`) | 형식 틀림 「날짜는 YYYY-MM-DD 로 적어 주세요」 · 시작 > 종료 「시작일이 종료일보다 늦습니다」 · 오늘 이후 「오늘 이후 날짜는 고를 수 없습니다」 · 길이 초과 「최대 N일까지 고를 수 있습니다」. 하나라도 걸리면 「적용」 비활성 |
| 최대 일수 | 응답 `max_days`, 응답 전 365(`DEFAULT_MAX_DAYS`) |
| 서버가 기간을 거절 | 오류 코드 `INVALID_PERIOD` 이면 본문 대신 메시지 + 「최근 30일로」 단추(`AppShell.tsx` `Main`) |
| 탭 이동 | 탭 링크에 현재 `from` · `to` 를 붙인다(`tabMemory.ts`) |

### 0.4 탭별 URL 기억 (`tabMemory.ts`, `AppShell.tsx`)

기간 키(`from` · `to`)를 뺀 나머지 쿼리(`tool` · `f` · `q` · `sort`)를 탭 경로별로 메모리(React state, 브라우저 저장소 아님)에 기억해 탭 링크에 붙인다. 사람별과 프로젝트별이 같은 키를 쓰므로 탭마다 따로 기억한다. PDF 메뉴도 이 기억값(`useTabParams`)으로 사람별 · 프로젝트별 표 상태를 읽는다.

### 0.5 데이터 받기 (`api/dashboard.ts`, `api/client.ts`)

- 한 번의 `GET /api/usage/dashboard/?from=&to=` 응답(`Dashboard`)이 개요 · 사람별 · 프로젝트별 · 활용 현황 · PDF 를 모두 그린다. 캐시 키 `["dashboard", from, to]`, `staleTime: Infinity`, `retry: false`. 자동 재요청 없음.
- 개요 숫자 카드의 직전 기간 비교용으로 `prev.from` · `prev.to` 로 같은 API 를 한 번 더 부른다(`KpiCards.tsx`).
- 새로고침 단추: `refreshToday()` + `unit` · `day` 캐시 삭제 + dashboard 재요청. 받는 동안 단추 「새로고침 중」, 기존 화면 유지(`TopBar.tsx` `RefreshButton`). 응답 전에는 단추 비활성.
- 재요청 실패 시 개요 · 활용 현황은 노란 경고 띠 「데이터를 불러오지 못했습니다. 사유 기존 화면 유지」. 사람별 · 프로젝트별은 응답이 없을 때만 오류 상자.
- 응답 봉투: `{success, code, message, results, errors}`(`api/envelope.ts`). 401이면 refresh 토큰으로 한 번 갱신 후 재시도, 갱신 실패(400 · 401)면 로그인으로.
- 도구 하나만 실패(`J.error` 또는 `S.error`, `tools.*` null)하면 그 도구 칸만 오류 상자 「데이터를 불러오지 못했습니다. 사유」. 둘 다 실패면 「두 도구 모두 조회 실패」(개요 · 활용 현황 · PDF).

### 0.6 테마 (`theme.ts`)

`localStorage["ix-theme"]` 에 고른 값만 저장. 없으면 시스템 `prefers-color-scheme` 을 따른다. `html[data-theme]` 로 적용, ◐ 단추로 light/dark 전환. PDF 출력은 `ForcedTheme` 으로 라이트 고정.

### 0.7 반응형 (Tailwind 기본 중단점, `styles/*.css` 에 재정의 없음)

| 화면 | 폭 기준 | 동작 |
|---|---|---|
| 개요 숫자 카드 줄 | `sm`(640px) / `lg`(1024px) | 640 미만 한 칸 · 640 ~ 1023 두 칸 · 1024 이상 네 칸(`grid gap-4 sm:grid-cols-2 lg:grid-cols-4`) |
| 개요 나머지 줄(3칸 · 2칸 · 집중도 줄) | `lg`(1024px) | 1024 이상에서만 열 트랙(`lg:grid-cols-[...]`). 그 미만은 열 트랙 없는 `grid gap-4` 라 한 칸씩 쌓임 |
| 활용 현황 줄들 | `lg` | 1024 이상 2칸, 미만 한 칸 |
| 회수 상세 안 표 둘 | `sm` | 640 이상 2칸 |
| 사람별 펼침 | `sm` | 640 이상 가로로 두 칸 |
| 앱 틀 | `sm` JS 쿼리 | 640 미만 모바일 메뉴 |

**[기획 문서와 다름]**
기획: 개요는 1100px 아래에서 줄 1만 2칸, 나머지 한 칸씩 / 코드: 1024px(`lg:`)부터 줄이 갈라지고, 줄 1은 640px부터 2칸(검증 문서 `docs/verify-v0.0.4.md` 의 「알려진 실패」 A3-2 · A5-31 과 같은 원인)

### 0.8 옆 패널 (`unit/*`)

개요 · 프로젝트별 · 활용 현황의 줄과 막대를 누르면 오른쪽 고정 패널(폭 `w-140` = 560px, `max-w-full`, 뒤 화면은 흐린 막)이 열린다. 조회 기간이 바뀌면 패널은 닫힌다(`UnitPanelProvider.tsx`). 세 종류:

| 종류 | 여는 곳 | API | 내용 |
|---|---|---|---|
| 단위(unit) | 개요 프로젝트 표 줄 · 프로젝트별 줄 · 활용 현황 상위 막대 · 활동 없는 목록 줄 · 하루 패널의 단위 줄 | `GET /api/usage/unit/?id&from&to` | 숫자 칸(참여자 · 활동 건수 · 최근 활동 · 목록 밖 n명은 0 초과일 때만), 참여자 표(10줄 `SHOWN_PERSONS` 기준 + 전체 보기), 워크스페이스면 「시트」 표(줄을 누르면 그 시트 패널로), 그 밖은 「상태별」 표. 활동 0이면 「기간 활동 없음 · 마지막 활동 날짜(n일 전)」 + 「그날 활동한 사람」 표, 날짜 없으면 「활동 기록 없음」 |
| 하루(day) | 개요 일별 활동 면적 위 클릭 · 활용 현황 일별 막대 클릭 · 「날짜 고르기」 선택 상자 | `GET /api/usage/day/?tool&day` | 머리 「M월 D일 (요일) Jira 활동」 · 숫자 칸 · 「사람」 표 · 「스페이스/시트」 표(줄 누르면 단위 패널, 머리에 `‹ M월 D일` 로 돌아옴). 활동 0이면 「이날 활동 없음」 |
| 리스크(risk) | 활용 현황 리스크 표 줄 | 없음(dashboard `risk` 값) | R/O 배지 · 상태 · 담당 · 마지막 수정(날짜 · n일 전) · 설명, 같은 시트 다른 리스크 목록 |

- 단위 패널 종류 표시: id 접두 `j:` Jira 스페이스 · `w:` Smartsheet 워크스페이스 · `s:` Smartsheet 시트(`UnitPanel.tsx` `KIND_TEXT`). 모르는 접두면 예외를 던진다.
- 캐시 키: unit `["unit", id, from, to]`, day `["day", tool, day]`. 둘 다 `staleTime: Infinity`.
- 닫기: `✕` · 막 클릭 · Esc. 포커스 가둠(`useModalFocus`), 닫으면 연 요소로 포커스 복귀. 모션 줄이기 설정이면 애니메이션 없음.
- 받기 실패는 패널 안 「…불러오지 못했습니다」 + 다시 시도.

---

## 1. 개요 (`/`, `pages/OverviewPage.tsx`, `pages/overview/*`)

위에서 아래 순서(`OverviewBody.tsx`). 숫자는 모두 dashboard 응답 칸이고, 화면에서 계산하는 것은 각 항목에 「화면 계산」으로 따로 적었다.

| 줄 | 카드 | 격자(1024px 이상) |
|---|---|---|
| 0 | 안내 줄(NoticeLine) | 한 줄 |
| 1 | 숫자 카드 넷 | 4등분 |
| 2 | 두 도구 교차 · 일별 활동 · 계정 회수 | `1fr 1.6fr 1fr` |
| 3 | Jira 프로젝트 표 · Smartsheet 시트 표 | 2등분 |
| 4 | 활동 집중도 · 미사용 기간 분포 · 요일 리듬 | `1.2fr 1fr 1fr` |
| 5 | 단계별 비교 · 계정 회수 상세 | 2등분 |
| 6 | 수집 상태 | 한 칸 |

### 1.1 안내 줄 (`NoticeLine.tsx`)

도구별로 해당할 때만 회색 줄에 나열. 없으면 줄 자체가 없다.
- `history_from > period.from` 이면 「Jira: YYYY-MM-DD 이후 활동만」.
- `fill_pending > 0` 이면 「Jira 활동 채우는 중 · n일 남음」.
- `accounts_note` 가 있으면 「도구: 문구」.

### 1.2 숫자 카드 넷 (`KpiCards.tsx`, `KpiCompare.tsx`, `overviewMath.ts` `totalsOf`)

`tools.jira` · `tools.smartsheet` 중 null 아닌 것만 합산(`totalsOf`).

| 카드 | 큰 숫자 | 아래 줄 | 도구별 비교 줄 | 증감 |
|---|---|---|---|---|
| 계정 · 두 도구 | Σ `accounts` | 「사용 Σused · 미사용 Σunused」 | 분할 막대(길이 = 도구 계정 ÷ 합) + 「Jira n」 「Smartsheet n」 | 큰 줄에는 없음. 비교 줄에 올리면 말풍선(「직전 N일 대비」 도구별 ▲▼, 색 없음) |
| 사용률 | `pctHalfUp(Σused, Σaccounts)` % | ▲▼ n%p 직전 N일 | 고리 둘(64px SVG, 도구별 `used ÷ accounts` 반올림 %) + 「사용 ÷ 계정 / Jira a/b / Smartsheet a/b」 | 말풍선 도구별 %p(초록 ▲ · 빨강 ▼) |
| 활동 건수 | Σ `items` | ▲▼ 직전 N일 | 추세선 둘(우측, 각 도구 `daily` 의 마지막 30개 값, 공통 눈금 = 값 중 최대 또는 1, 점 2개 미만이면 그리지 않음) + 분할 막대(「Jira n 티켓」 「Smartsheet n 행」) | 말풍선 도구별 |
| 1인당 활동 | `divHalfUp(Σaccount_items, Σused)` 건 | ▲▼ n건 직전 N일 | 두 줄 가로 막대(도구 `per_person`, 길이 = 값 ÷ 큰 쪽). 값이 서로 달라야 큰 쪽 굵게(같으면 굵음 없음) | 말풍선 도구별 `per_person` 차 |

**화면 계산(개요 숫자 카드)**
- 합계 3개(계정 · 사용 · 미사용 · 활동 건수)는 두 도구 값을 더한다.
- 사용률 = 정수 반올림(0.5 올림) `pctHalfUp`. 분모 0이면 0.
- 합계 1인당 = Σ`account_items` ÷ Σ`used` 를 0.5 올림(`divHalfUp`). 분모 0이면 0.
- 증감 = 지금 합계 - 직전 기간 응답으로 같은 방식으로 만든 합계. 직전 응답이 없거나 로딩 중이면 증감은 「-」. 0이면 「직전과 같음」. 증감 숫자 색: 양수 `act`(초록), 음수 `idle`(빨강).
- 막대 · 고리 길이, 추세선 좌표, 말풍선 도구별 차이(`pick(now) - pick(prev)`, 도구 데이터가 없으면 「-」).

**[기획 문서와 다름]**
기획: 합계 1인당은 화면에서 나누지 않고 서버 `total.per_person` 을 쓴다(f5 대조표 23 검증 후속) / 코드: `Dashboard` 타입에 `total` 이 없고 화면이 Σ`account_items` ÷ Σ`used` 로 계산한다

### 1.3 두 도구 교차 (`CrossCard.tsx`, `overviewMath.ts` `crossCounts`)

2×2 칸. 행 = Jira 사용 / 미사용 · 없음, 열 = Smartsheet 사용 / 미사용 · 없음. 머리 오른쪽 「사람 N명」(`persons.length`). 아래 「칸의 수 = 사람 수. 오른쪽 아래가 회수 검토 1순위」.

**화면 계산**: `persons` 를 돌며 `j?.used === true`, `s?.used === true` 로 판정. 둘 다 true = 둘 다 사용, 하나만 true = 그 도구만, 둘 다 아니면(계정 없음 포함) 둘 다 미사용.

칸을 누르면 `/people` 으로 push 이동. 쿼리는 현재 기간(`from` · `to`)만 이어받고 아래 값을 덮어쓴다(`usePeopleLink`).

| 칸 | 칸 수 판정 | 열리는 URL 쿼리 | 사람별에서 실제로 걸리는 조건(`people/filter.ts`) | 줄 수 = 칸 수? |
|---|---|---|---|---|
| 둘 다 사용 | j 사용 AND s 사용 | `f=used` | 도구 `both`: 두 계정 중 하나라도 `used` | 아님. 둘 다 + Jira만 + Smartsheet만 |
| Jira만 | j 사용 AND s 미사용 | `f=used&tool=j` | Jira 계정이 있고 `j.used` | 아님. Jira만 + 둘 다 |
| Smartsheet만 | s 사용 AND j 미사용 | `f=used&tool=s` | Smartsheet 계정이 있고 `s.used` | 아님. Smartsheet만 + 둘 다 |
| 둘 다 미사용 | j 사용 아님 AND s 사용 아님 | `f=idle` | 도구 `both`: 두 계정 중 하나라도 `used === false` | 아님. 둘 다 미사용 중 계정 있는 사람 + 한쪽만 사용하고 다른 쪽 계정이 미사용인 사람. 계정이 둘 다 없는 사람은 칸에는 세지만 줄에는 안 나옴 |

이유(필터 코드): `matchesFilter` 는 사람의 계정들(`tools()`)에 `some(tool.used === (filter === "used"))` 를 쓴다. 「두 도구」 모드의 `used` 는 「어느 한 도구라도 사용」, `idle` 은 「어느 한 도구라도 미사용」이라 겹침이 생긴다. 교차 칸은 두 도구를 동시에 보는 배타 분류라서 숫자가 어긋난다. 필터 단추의 인원 수(`filterCounts`)도 같은 규칙이라 칸 수와 맞지 않는다.

**[기획 문서와 다름]**
기획: 칸 클릭은 `cell=both-idle` · `jira-only` · `smartsheet-only` · `both-used` 로 열리고 줄 수 = 칸 수, 칩 「개요 칸 · … ×」 로 해제(f5 대조표 24 검증 후속) / 코드: `cell` 파라미터와 칩이 없고 `f` · `tool` 로 열려 줄 수가 칸 수와 다르다

### 1.4 일별 활동 (`DailyAreaCard.tsx`)

인라인 SVG(900×210 viewBox) 면적 + 선 두 계열(Jira 티켓 · Smartsheet 행), 범례는 머리 오른쪽.
- 날짜 축: `tools.jira.daily` 가 있으면 그 날짜들, 없으면 Smartsheet 것. 7개마다(index 0, 7, 14...) `M/D` 라벨.
- 세로 눈금 3개: 0 · 중간값 · 최댓값(`top` = 두 계열 값 중 최대, 최소 1).
- 데이터가 없으면 「해당 데이터 없음」.
- 날짜별 세로 띠 단추: 올리면 점선 + 말풍선 「M/D Jira n Smartsheet n」. 누르면 하루 패널(0.8절). 띠 단추는 `tabIndex=-1` 이라 키보드 초점은 받지 않는다(키보드용 날짜 선택 상자는 활용 현황에만 있음).
- 눌렀을 때 도구 선택(화면 계산): Smartsheet 데이터가 없거나, Jira 데이터가 있고 그날 Jira 값 ≥ Smartsheet 값이면 Jira, 아니면 Smartsheet.
- 사용률 고리는 이 카드에 없다(숫자 카드에 있음).

### 1.5 계정 회수 카드 (`ReclaimCard.tsx`)

- 머리 오른쪽 「직전 N일 → 최근 N일」(N = `period.days`).
- 숫자 넷 = `reclaim_total`(서버 값 그대로): 회수 대상 · 회수 · 신규 · 남은 대상. null 이면 「-」 회색. 글자색: 회수 `act`, 신규 `jira`, 남은 대상 `idle`.
- 도구별 한 줄에 막대 둘: 연한 색 = `reclaim.target`(직전 기간 미사용), 진한 색 = `unused`(지금 미사용), 오른쪽 「직전 → 지금」. 막대 길이 = 값 ÷ 도구 둘의 값 중 최대(0이면 0). **화면 계산**: 이 최댓값과 비율.
- 도구별 `reclaim.note` 가 있으면 「도구: 문구」 회색 줄.
- 아래 회색 「회수 = 회수 대상 중 지금 계정 목록에 없는 계정」. 「전체 보기」 단추는 `#reclaim-detail`(5줄의 상세 카드)로 부드럽게 스크롤. 요소가 없으면 예외. PDF 출력에서는 단추 없음.

**[기획 문서와 다름]**
기획: 숫자 색은 글자가 아니라 숫자 앞 작은 색 조각(f5 대조표 26) / 코드: 숫자 글자 자체에 색(`text-act` · `text-jira` · `text-idle`)

### 1.6 프로젝트 · 시트 표 (`ProjectBars.tsx`, `overviewMath.ts` `projectNodes`)

도구별 카드 하나씩(Jira 프로젝트 · Smartsheet 시트).
- 줄 목록: Jira = `tools.jira.tree` 첫 단계 그대로(순서는 서버 순서). Smartsheet = 워크스페이스 노드의 `children`(시트)을 펼쳐 **활동 값 내림차순, 같으면 이름순**으로 **화면에서 정렬**(**화면 계산**).
- 표 열: 프로젝트(시트) · 「활동 · 상태」 · 활동 · 참여자 · 최근 활동. 처음 5줄 + 「전체 보기 (n)」 / 「접기」.
- 「활동 · 상태」 막대 길이 = 그 줄 `value` ÷ 첫 줄 `value`(**화면 계산**). 막대 안 상태 띠 = 자식 노드(상태)별 `value` 비율(**화면 계산**, 합이 0이면 0폭), 정렬 순서는 Jira `new · indeterminate · done · other`, Smartsheet `todo · prog · done · hold · other`(상태 키는 노드 id 의 마지막 `:` 뒤). 색: 할 일 밝음 · 진행 중 중간 · 완료 진함, 그 밖은 회색(`bg-other`).
- 최근 활동 = `last_days` → 「오늘」 · 「n일 전」 · 「활동 없음」.
- 줄을 누르면 단위 패널. 범례 「할 일 · 진행 중 · 완료 · 막대 길이 = 활동 티켓(행)」.
- `quiet` 가 있으면 「활동 없는 스페이스(시트) n개는 빠짐」. 아래 「상태 띠 = 지금 티켓(행)의 상태 비율 · 줄을 누르면 참여자」.
- 도구 데이터 null 이면 오류 상자, 줄 0개면 「해당 데이터 없음」.

### 1.7 활동 집중도 (`SpreadCards.tsx` `ConcentrationCard`, `overviewMath.ts` `concentration`)

**화면 계산**
- 사람별 활동 = `persons[].j.count + s.count`(계정 없으면 0). 0 인 사람은 뺀다. 내림차순.
- 총합 = 위 값의 합. 누적합을 만들고 「누적 × 5 ≥ 총합 × 4」 가 처음 되는 순번(1부터) = 80% 지점 `top80`.
- 그림(SVG 520×170): 연한 막대 = 개인 활동(맨 앞 사람 대비 높이의 절반), 굵은 선 = 누적 비율, 가로선 50 · 80 · 100%, 80% 지점에 세로 점선 + 「상위 n명이 활동의 80%」(오른쪽 끝에 가까우면 글자를 점선 왼쪽에 둠).
- 아래 「활동 많은 사람 →」 · 「사용 n명」(= 활동 0 초과 사람 수, `used` 플래그와는 별개). 총합 0이면 「해당 데이터 없음」. 회색 「곡선이 가파를수록 소수에게 몰려 있음」.

### 1.8 미사용 기간 분포 (`SpreadCards.tsx` `IdleSpanCard`, `overviewMath.ts` `idleSpans`)

**화면 계산**
- 대상: `j.used !== true` 이고 `s.used !== true` 인 사람(계정 없는 사람 포함).
- 마지막 활동 = 두 도구 `last` 중 늦은 날. 없거나, 두 도구 `history_from` 중 이른 날(`historyStart`)보다 앞이면 「기록 전」.
- 그 밖은 경과일 = `data.today` - 마지막 활동일(일수 차). 1~30 · 31~60 · 61~90 · 91 이상으로 4구간.
- 막대 다섯: 「1~30일」 · 「31~60」 · 「61~90」 · 「90일+」 · 「기록 전」. 높이 = 값 ÷ 최댓값(최소 1), 막대 위 숫자. 머리 오른쪽 「미사용 n명」(다섯 합).
- 막대를 누르면 어느 막대든 `/people?...&f=idle`(기간 이어받음, 구간 구분 없음). 줄 수는 1.3절 「둘 다 미사용」 칸 설명과 같은 이유로 막대 합과 다르다.
- 아래 「기록 전 = 활동 기록 시작(날짜) 전부터 안 씀」. `history_from + 90일` 이 오늘보다 뒤면 「날짜 부터 90일 구간이 참」 덧붙임.

**[기획 문서와 다름]**
기획: 구간 나누기는 서버 `idle_bins` 를 그대로 그리고 이름표는 서버 `label`(「31~60일」 꼴)(f5 대조표 29 검증 후속) / 코드: `Dashboard` 타입에 `idle_bins` 가 없고 화면이 위 규칙으로 직접 나누며 이름표는 「31~60」 · 「61~90」(고정 문자열)

### 1.9 요일 리듬 (`SpreadCards.tsx` `WeekdayCard`, `overviewMath.ts` `weekdaySums`)

**화면 계산**: 도구별 `daily` 의 `day`(YYYY-MM-DD)를 UTC 요일로 바꿔 월~일 7칸에 값을 합산. 막대 쌍(Jira · Smartsheet) 높이 = 값 ÷ 두 도구 14개 값 중 최대(최소 1). 기간이 7일 미만이면 「7일 이상 기간에서 보입니다」. 아래 「조회 기간 일별 활동을 요일로 묶음」. 막대 위 숫자는 없고 aria-label 에만 값이 있다.

### 1.10 단계별 비교 (`LevelTable.tsx`)

가운데 「구분」 열, 왼쪽 Jira · 오른쪽 Smartsheet 각 「전체 · 활동 · 비율」.
- 줄: 스페이스 : 워크스페이스(`levels` 의 `space` / `workspace`) · 프로젝트 : 시트(`project` / `sheet`) · 계정(`accounts`, `used`) · 맨 아래 굵은 「티켓 : 행 활동」(`ticket` / `row` 의 `active` 만, 전체 없음 → 숫자 하나가 세 칸을 차지).
- 비율(**화면 계산**) = `pctHalfUp(active, total)` %. `total` 이 null 이면 활동 숫자만. 해당 레벨이 없으면 「데이터 없음」.

### 1.11 계정 회수 상세 (`ReclaimDetail.tsx`, `format.ts`)

- 머리 오른쪽 「직전 MM.DD-MM.DD / 조회 MM.DD-MM.DD」(`prev`, `period`).
- 도구별: 숫자 넷(`reclaim.target · reclaimed · new · remaining`), `note` 가 있으면 점선 상자. 「회수 계정」 표(이름 · 회수일 · 사유 · 최근 활동)와 「신규 계정」 표(이름 · 들어온 날). 각 5줄 + 「전체 보기 (n)」, 비면 「없음」.
- 회수일(**화면 계산**, `reclaimDay`): `changed_at` 있으면 KST 「MM-DD HH:mm」, 없고 `day` 없으면 「-」, `prev_day` 없거나 `day` 하루 전이면 「MM-DD」, 아니면 「(prev_day+1) ~ day 사이」.
- 사유 한글: 삭제 · 비활성 · 배정 해제 · 초대 거절 · 좌석 변경 · 기타, 없으면 「-」. 최근 활동 = 종료일 기준 「n일 전」(**화면 계산** `daysAgo`).
- 도구 `reclaim` null 이면 그 도구 칸만 오류 상자.

---

## 2. 사람별 현황 (`/people`, `pages/PeoplePage.tsx`, `people/filter.ts`, `pages/people/*`)

### 2.1 URL 파라미터 (`usePeopleParams.ts`)

| 키 | 값 | 기본(쿼리 없음) | 비고 |
|---|---|---|---|
| `f` | `idle` · `used` | 전체 | 그 밖의 값은 전체로 읽는다 |
| `tool` | `j` · `s` | 두 도구 | |
| `q` | 검색어 | 빈 값 | 이름 · 이메일에 대소문자 무시 부분 일치 |
| `sort` | `열:asc|desc` | 없음(응답 순서) | 열 키 `js jl jc name ss sl sc`. 현재 도구에서 안 보이는 열이면 무시 |
| `from` `to` | 조회 기간 | 0.3절 | |

변경은 모두 `replace` 로 쓴다(뒤로 가기 기록을 쌓지 않음). 도구를 바꾸면 숨겨진 열로 정렬 중이던 정렬은 해제된다.

### 2.2 화면

- 필터 단추 「전체 n · 미사용 n · 사용 n」, 도구 단추 「두 도구 · Jira · Smartsheet」, 검색 「이름 · 이메일 검색」, 「모두 펼치기 / 모두 접기」.
- 필터 규칙(`matchesFilter`): 도구가 `j`/`s` 이면 그 도구 계정이 없는 사람은 제외. 「미사용」 = 선택된 계정 중 하나라도 `used === false`, 「사용」 = 하나라도 `used === true`(두 도구 모드는 겹침. 1.3절 참고). 단추의 인원 수는 같은 규칙으로 센 값(`filterCounts`, 검색어는 반영하지 않음).
- 표 열(도구별 표시): Jira 「상태 · 최근 활동 · 활동 티켓」 + 「이름」 + Smartsheet 「상태 · 최근 활동 · 활동 행」. 도구가 `j` 면 Smartsheet 쪽 숨김(`s` 는 반대). 머리 위 줄에 도구 이름(색 줄).
- 이름 칸: 이름 + 이메일 `@` 앞부분. 상태: 「● 사용」 · 「○ 미사용」 · 「계정 없음」. 최근 활동: 계정 없음 「-」, `last` null 「활동 없음」, 그 외 종료일 기준 「오늘 / n일 전」. 활동 수: 계정 없음 「-」.
- 정렬: 열 머리 클릭 = 오름 → 내림 → 해제 순환. 빈 값(계정 없음 등)은 방향과 무관하게 맨 뒤, 같으면 이름(`localeCompare` ko). 이름 · 날짜는 문자열 비교, 상태는 사용 1 / 미사용 0.
- 펼침: 줄(이름 단추)을 누르면 아래에 「Jira 스페이스」 · 「Smartsheet 시트」 단위별 `이름 - n건`(`units`). 없으면 「활동 없음」 / 「계정 없음」. 펼침 상태는 컴포넌트 state(URL · 기억 없음). 「모두 펼치기」는 지금 보이는 줄 전부.
- 빈 표 「해당 인원 없음」.
- 도구 보기: Jira만 보면 Smartsheet 계정만 있는 사람은 사라지고, 단추의 인원 수도 그 도구 기준으로 바뀐다.

---

## 3. 프로젝트별 현황 (`/projects`, `pages/ProjectsPage.tsx`, `projects/rows.ts`, `pages/projects/*`)

| 키 | 값 | 기본 |
|---|---|---|
| `tool` | `s` | Jira(`j`) - `j` 는 쿼리에 안 쓴다 |
| `f` | `active` · `quiet` | 전체 |
| `q` | 이름 부분 일치(대소문자 무시) | 빈 값 |
| `sort` | `열:asc|desc`, 열 `name ws people items last` (Jira 는 `ws` 없음) | 활동 건수 내림차순(`items:desc`) |

- 도구 단추 「Jira · Smartsheet」(「두 도구」 없음), 필터 「전체 · 활동 · 활동 없음」(개수 붙임, 검색어 미반영), 검색 「이름 검색」.
- 줄 만들기(**화면 계산** `projectRows`): 활동 줄 = Jira `tree` 첫 단계 / Smartsheet 워크스페이스의 `children`(시트, 워크스페이스 이름을 `ws` 칸으로). 활동 없는 줄 = `quiet`(참여자 0 · 건수 0, 최근 활동 = `last_day` 가 있으면 종료일 - `last_day` 일수, 없으면 「기록 없음」).
- 열: Jira 「스페이스 · 참여자 · 활동 건수 · 최근 활동」, Smartsheet 「시트 · 워크스페이스 · 참여자 · 활동 건수 · 최근 활동」. 최근 활동 정렬은 값이 클수록 오래된 것(`-lastDays`)으로 비교, 빈 값은 맨 뒤, 동점은 이름순.
- 활동 없는 줄 글자는 회색. 줄을 누르면 단위 패널(0.8절). 도구 데이터 null 이면 오류 상자. 빈 표 「해당 없음」.
- 도구를 바꾸면 현재 정렬이 새 도구의 열에 없으면 해제.

---

## 4. 활용 현황 (`/activity`, `pages/ActivityPage.tsx`, `pages/activity/*`)

도구 둘이 모두 실패하면 「두 도구 모두 조회 실패」. 줄은 `lg`(1024px) 이상에서 2칸.

| 카드 | 내용 | 응답 칸 |
|---|---|---|
| 「Jira 스페이스별 활동 (상위 10)」 · 「Smartsheet 시트별 활동 (상위 10)」 | HTML 단추 막대 목록. 막대 길이 = 값 ÷ 목록 중 최대(**화면 계산**). 이름 말줄임 + 말풍선(title)에 전체 이름. 누르면 단위 패널. 비면 「해당 데이터 없음」 | `top[]` (`id`, `name`, `value`) |
| 「Jira 일별 활동」 · 「Smartsheet 일별 활동」 | ECharts 세로 막대(x = `M/D`, 눈금 정수, 말풍선 「M/D 활동 n」, 높이 `h-64`). 막대를 누르면 하루 패널. 머리 오른쪽 「날짜 고르기」 선택 상자(활동 > 0 인 날만, 최근 날 먼저, 「M월 D일 (요일)」). 비면 「해당 데이터 없음」 | `daily[]` |
| 「활동 없는 스페이스 n」 · 「활동 없는 시트 n」 | 이름 + 「마지막 활동 YYYY-MM-DD」 또는 「기록 없음」 단추 목록(최대 높이 `max-h-64` 스크롤), 없으면 「없음」. 누르면 단위 패널 | `quiet[]` |
| 「Smartsheet 리스크 표시 작업」 | 「리스크 표시 작업 n건」 + 표(리스크 작업 · 시트 · R/O 배지), 6줄 + 「전체 보기 (n)」. 줄을 누르면 리스크 패널. Smartsheet 도구 데이터가 null 이면 오류 상자, `risk` null 이면 건수 「-」, 0건이면 「해당 없음」 | `risk[]` (`t`, `sh`, `as`, `ro`, `desc`, `st`, `m`) |

- 이 화면에는 화면 합산 · 비교 계산이 막대 길이 비율 외에 없다.
- 일별 막대의 ECharts 는 `charts/echarts.ts` 에서 필요한 부분만 불러온다(색 = 테마 팔레트 `jira` / `ss`).

---

## 5. 판단 기준 (`/criteria`, `pages/CriteriaPage.tsx`, `components/Criteria.tsx`)

조회 기간 컨트롤 없음. 정적 문구(API 없음). 세 묶음, 각 용어는 왼쪽 용어 + 오른쪽 한 줄, 「자세히」가 있는 용어만 `<details>` 로 펼침(기본 접힘. PDF 에서는 모두 펼침 `expanded`).

| 묶음 | 용어(`Criteria.tsx`) |
|---|---|
| 사용 판단 | 활동 · Jira 활동 · Smartsheet 활동 · 사용/미사용 · 조회 기간 · 단계 비교 · 참여자 · 프로젝트 막대 |
| 계정 회수 | 계정 · 목록 밖 활동 · 직전 기간 · 회수 대상 · 회수 · 신규 · 남은 대상 · 회수일/사유 |
| 수집 | 수집 주기 · 데이터 보관 |

문구 원문은 `components/Criteria.tsx` 의 상수 `CRITERIA`. 이 문서에는 옮기지 않는다(문구 정의의 정본은 코드).

---

## 6. 수집 상태와 수집 관리 (개요 맨 아래, `components/CollectPanel.tsx`)

- 모든 로그인 사용자(개요를 볼 수 있는 등급): 도구별 「기준 시각」(`at`, KST `YYYY-MM-DD HH:mm`) · 「마지막 수집」(`last_run`: 성공 / 실패 / 진행 중 + 시작 시각, 실패면 `error`, 없으면 「기록 없음」) · `fill_error` 가 있으면 「활동 채우기 실패 MM-DD HH:mm · 사유」 · `stale` 문구.
- 시스템 관리자(`tier === "master"`, `useIsSystemAdmin`)에게만 머리 오른쪽에 `⋯`(aria 「수집 관리」). 메뉴: 「Jira 전체 수집 다시 시도」 · 「Smartsheet 전체 수집 다시 시도」(`POST /api/usage/collect/full/` `{tool}`). 성공 시 「요청됨 · 20초 안에 시작」, 실패 시 서버 메시지. 429 면 `Retry-After` 초 동안 그 도구 항목 잠금. 요청 중 두 항목 모두 비활성.
- 결과는 자동으로 다시 받지 않는다(새로고침을 눌러야 반영).
- 개요 응답 전에는 「불러오는 중」.

---

## 7. PDF 저장 (`pdf/PdfMenu.tsx`, `PrintView.tsx`, `exportPdf.ts`)

- 위 막대 「PDF 저장」(응답 전 비활성) → 팝오버 「PDF 저장 범위」: 「전체」(사람별 현황은 지금 필터 · 검색 그대로) / 「요약만」(개요 상세 · 사람별 · 프로젝트별 제외, 이름과 이메일 제외). 「저장」 · 「취소」, 실패 시 「다시 시도」.
- 순서: 저장 지원 확인(`<a download>` 가능 여부) → 숨김 `PrintView` 를 `document.body` 에 포탈 → 두 프레임 대기 → `html2canvas`(동적 import) + `jspdf` 로 **긴 한 페이지** JPEG(품질 0.92) PDF → 「저장 확인 창에서 허용」 → 저장 → 「저장됨」 후 1.5초 뒤 닫힘. 한 번에 한 작업(busyRef).
- 캔버스 배율 = 0.8 ~ 2 사이로 `30000 ÷ 요소 높이` 를 제한. 페이지 크기는 가로 · 세로 각각 최대 14400pt 로 줄여 맞춘다(`MAX_PT`).
- 파일명: `Jira_Smartsheet_사용률현황_YYYYMMDD_HHmm.pdf`(KST), 요약이면 끝에 `_요약`.
- 출력물(폭 `w-320` = 1280px, 라이트 고정, `inert`): 머리(INTERX · 제목 · 「YYYY.MM.DD - YYYY.MM.DD (N일)」) → 개요(전체는 회수 상세 포함, 요약은 제외) → [전체만] 사람별 현황(필터 · 검색 · 정렬 반영, **모든 줄이 펼쳐진 채**) → [전체만] 프로젝트별 현황(지금 도구 · 필터 · 검색 · 정렬) → 활용 현황 → 판단 기준(모두 펼침).
- 출력용 격자는 화면 폭과 무관하게 고정 열(`PRINT`: 숫자 카드 4열, 3칸 줄 `1fr 1.6fr 1fr`, 2칸, 집중도 줄 `1.2fr 1fr 1fr`)이다.
- 출력에서 표의 `전체 보기` 단추는 없고, 줄 수 제한 표는 앞 5(리스크 6)줄 + 「외 n건」(`components/ShowAll.tsx`). 일별 막대의 「날짜 고르기」 · 회수 카드의 「전체 보기」 는 숨김. 도구 둘이 모두 실패하면 각 절에 「두 도구 모두 조회 실패」.
- 요약 출력의 이름 · 이메일: 사람별 표와 회수 상세 표(이름 칸)를 싣지 않는 것으로 제외한다. 활용 현황의 리스크 표 「담당」은 패널에만 있어 출력에 없다.

---

## 8. 로그인 · 비밀번호

### 8.1 보호 흐름 (`auth/RequireViewer.tsx`, `auth/AuthProvider.tsx`, `api/client.ts`)

1. 세션(브라우저 `sessionStorage["ix-refresh"]`)이 없으면 `/login` 으로 replace, 원래 위치를 `state.from` 으로 보낸다.
2. 있으면 `GET /users/me/` 호출: 로딩 「불러오는 중」, 실패면 오류 줄 + 「다시 시도」 · 「로그아웃」.
3. `must_change_password` 이면 `/password` 로 이동.
4. 등급이 `operator` · `admin` · `master` 가 아니면(= `user`) 「볼 권한이 없습니다」 화면: 「관리자에게 운영자 등급을 요청하세요」 + 「로그아웃」 · 「다른 계정으로 로그인」(둘 다 로그아웃 동작).
5. 통과하면 앱 틀 + 화면.

- access 토큰은 메모리, refresh 토큰은 `sessionStorage`. API 가 401 이면 한 번만 `POST /users/auth/refresh/`(동시 요청은 하나로 합침) 후 재시도. 갱신이 400 · 401 이면 토큰을 지우고 `/login` 으로(알림 문구 포함). `TEMP_PASSWORD_EXPIRED` 는 즉시 세션 종료. 오류 코드 `PASSWORD_CHANGE_REQUIRED` 이면 `/password` 로 이동.
- 로그인 · 비밀번호 변경 성공 후 `state.from`(경로 + 쿼리 + 해시)으로 이동. `from` 이 로그인 · 비밀번호 화면이거나 없으면 `/`.
- 로그아웃: `POST /users/auth/logout/` 실패해도 이 브라우저 토큰은 지우고 캐시를 비운 뒤 `/login`.

### 8.2 로그인 (`pages/LoginPage.tsx`, `auth/GoogleButton.tsx`, `auth/messages.ts`)

- 아이디 · 비밀번호 입력, 「로그인」(`POST /users/auth/login/ {username, password}`), 안내 「비밀번호를 잊었으면 관리자에게 재발급을 요청하세요」.
- 「또는」 아래 Google 로그인: 환경변수 `VITE_GOOGLE_CLIENT_ID` 가 비어 있으면 비활성 「Google 계정으로 로그인 [준비 중]」. 있으면 Google Identity Services 스크립트를 불러와 공식 버튼을 그리고, 받은 credential 을 `POST /users/auth/google/ {credential}`. 스크립트 로드 실패나 503 이면 「다시 시도」 단추.
- 오류 문구: 429 「로그인 시도가 많습니다. 1분 뒤 다시 시도」 · 임시 비밀번호 만료 「임시 비밀번호가 만료됐습니다. 관리자에게 재발급을 요청하세요」 · 401 「아이디 또는 비밀번호가 맞지 않습니다」 · Google `GOOGLE_TOKEN_INVALID` 「로그인을 확인하지 못했습니다」 · `DOMAIN_NOT_ALLOWED` 「회사 계정으로만 로그인할 수 있습니다」 · `ACCOUNT_LOCKED` 「잠긴 계정입니다. 관리자에게 문의하세요」 · 그 밖은 서버 메시지.
- 세션이 끊겨 돌아온 경우 `state.notice` 문구를 오류 칸에 미리 보인다.

### 8.3 비밀번호 바꾸기 (`pages/PasswordPage.tsx`)

- 진입: 사용자 메뉴 「비밀번호 바꾸기」, 임시 비밀번호 로그인 직후 자동. 세션 없으면 `/login`.
- 안내 「12자 이상, 영문 · 숫자 · 기호 섞기」. 현재 · 새 · 새 확인 입력. 새 비밀번호와 확인이 다르면 화면에서 「새 비밀번호가 서로 다릅니다」(요청 안 보냄). 그 외 검증은 서버: `POST /users/password/ {current_password, new_password}` 의 오류 목록(`errors[].message`)을 줄 목록으로 보임. 성공하면 새 토큰으로 교체하고 `from` 으로 이동. 「로그아웃」 단추 있음.
- 로그인 · 비밀번호 · 권한 안내 화면은 가운데 카드(`max-w-sm`) 레이아웃(`components/AuthLayout.tsx`).

---

## 9. 계정 관리 (`/accounts`, `pages/AccountsPage.tsx`, `api/accounts.ts`)

- 접근: 탭은 `admin` · `master` 에게만 보인다. 주소를 직접 열어도 `grantableTiers(내 등급)` 이 비면(= 관리자 미만) 「권한 안내 - 계정 관리는 관리자 이상 등급만 쓸 수 있습니다」. 권한 차단은 서버 몫이고 화면은 편의다.
- 등급 이름: user 일반사용자 · operator 운영자 · admin 관리자 · master 시스템 관리자.
- 부여 가능 등급(`grantableTiers`): 내 등급이 admin 이상이면 내 등급보다 낮은 것들(admin → 일반사용자 · 운영자, master → 일반사용자 · 운영자 · 관리자).
- 관리 가능 대상(`canManage`): 나 자신 제외, 대상 등급이 내 등급보다 낮거나 「master 가 master」.
- 새 계정: 「로그인 ID (회사 이메일)」(`type=email`) + 「계정 만들기」(`POST /users/accounts/ {login_id, role: "viewer"}`). 만들면 임시 비밀번호 대화상자(한 번만 보임, 복사 단추, 「N일 안에 로그인해 새 비밀번호로 바꾸세요」).
- 표 열: 아이디 · 등급 · 상태(사용 중 / 잠김) · 관리. 관리 칸(관리 가능한 줄에만):
  - 「비밀번호 재발급」(`POST /users/accounts/{id}/password/reset/`) → 임시 비밀번호 대화상자.
  - 등급 선택 상자(부여 가능 등급 중 현재 등급 제외) + 「등급 변경」(`PATCH .../tier/ {tier}`).
  - 「잠금」 / 「열기」(`PATCH .../active/ {is_active, reason}`): 사유 입력 대화상자(사유가 비면 제출 불가). master 등급 계정에는 이 단추가 없다.
- 안내 문구 「회원가입 · 메일 재설정 없음. 계정은 여기서 만들고 비밀번호는 재발급합니다」. 오류는 표 위 빨간 띠. 조회 기간 컨트롤 없음.

**[기획 문서와 다름]**
기획: 계정 관리는 시스템 관리자만(f5 경로 표) / 코드: 탭과 화면이 관리자(`admin`)에게도 열린다(관리자는 일반사용자 · 운영자만 부여). 수집 관리 `⋯` 만 시스템 관리자 전용

---

## 10. 기획 문서와의 차이 요약

| # | 자리 | 기획 | 코드 |
|---|---|---|---|
| 1 | 반응형 | 1100px 아래에서 줄 1만 2칸 | `lg` 1024px 부터 갈라짐, 줄 1은 640px 부터 2칸 |
| 2 | 합계 1인당 | 서버 `total.per_person` | 화면에서 Σ`account_items` ÷ Σ`used` |
| 3 | 교차 칸 링크 | `cell=…` · 줄 수 = 칸 수 | `f` · `tool` · 줄 수 ≠ 칸 수 |
| 4 | 미사용 기간 | 서버 `idle_bins` · 라벨 「31~60일」 | 화면 계산 · 라벨 「31~60」 |
| 5 | 회수 카드 색 | 숫자 앞 색 조각 | 숫자 글자색 |
| 6 | 계정 관리 접근 | 시스템 관리자만 | 관리자 이상 |
| 7 | TV 단추 모양 | 검은 바탕 흰 글자(f5 앱 틀) | 다른 단추와 같은 투명 단추(`TopBar.tsx` `TvLink`, 글자색 `text-ink-2`) |

**[기획 문서와 다름]**
기획: 위 막대 「TV」 단추는 검은 바탕 흰 글자로 다른 단추와 구분(f5 앱 틀) / 코드: 구분 스타일 없이 일반 링크 모양, 응답 `tv_enabled` 가 true 일 때만 보임
