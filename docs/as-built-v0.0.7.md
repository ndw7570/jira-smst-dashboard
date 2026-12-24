# v0.0.7 바뀐 점 (v0.0.6.7 `c5ea300` 대비, as-built)

「이용자별 프로젝트 현황」. 한 배포(zip `jira-smst-dashboard-v0.0.7-server.zip`). 커밋 `1993940`, `af20d7b`, `38f1447`(서버), `eb3a6da`(웹), `c0e2308`(TV). **스키마 바뀜**: 마이그레이션 `usage/migrations/0011_jira_issue_start_parent.py`. 기획: plan/specs/v0.0.7-이용자별프로젝트 의 f8 규칙 12, 13, f7 규칙 57, 58, f0 `JIRA_START_FIELD`.

**개인정보**: 스위치 둘(`PEOPLE_WORK_ENABLED`, `PEOPLE_WORK_TV_ENABLED`)은 기본 꺼짐 그대로. 운영에서 켜는 것은 CPIO 와 보안관리부서 승인 뒤. 단계 상세 목록은 티켓 제목을 보이므로 관리자 웹에만 있다. 시험과 이 문서의 이름, 이메일, 티켓 제목은 합성 값이다.

## 서버
| 자리 | 바뀐 것 |
|---|---|
| `jira_issue` | `start_date`(date NULL), `parent_key`(varchar 50 NULL), `parent_summary`(varchar 255 NULL), 마이그레이션 0011 |
| 설정 `JIRA_START_FIELD` | 기본 빈 값. 비면 시작일은 모두 만든 날. `.env.example` 둘과 `docs/run.md` 「4) Jira」 에 적음 |
| 수집 | 검색 칸에 `parent` 와 (설정됐으면) 시작일 칸. 20초 증분, 하루 1회 채우기, 전체 수집이 같은 `save_issue`. 시작일 값은 앞 10자 날짜, 날짜가 아니면 그 회차 오류(조용히 버리지 않음) |
| `manage.py jira_start_field` | 운영자용. `/rest/api/3/field` 에서 이름에 「start date」 가 든 칸의 id 와 이름, `--sample N`(기본 200) 최근 티켓의 채워진 비율만 찍음. 티켓 값과 키는 찍지도 저장하지도 않음 |
| people-work 응답 | 사람과 Jira 단위에 `start_date`, `start_is_created`, `end_date`. 묶음은 가장 이른 시작일(그날 실제 Start date 를 가진 티켓이 없을 때만 `start_is_created` true)과 가장 늦은 기한. 맡은 티켓 0, Jira 몫 없는 사람, `tool=smartsheet`, Smartsheet 단위는 null |
| `GET /api/usage/people-work/tickets/` | 새 API. 권한과 스위치는 people-work 와 같음. `person`, `stage`(todo, doing, done), `unit`(j: 만), 기간, `page`(50건). 틀린 입력 400 `INVALID_TICKET_QUERY`(40009). 정렬 종료일 빠른 순, 없는 것 뒤, 같으면 키. 티켓 링크는 Jira 주의 티켓과 같은 `risk.ticket_url` |
| TV 응답 | `people_work.top_active`, `least_active`(가린 이름과 활동 수, 각 5명, 겹치지 않음, 적은 쪽은 활동 1건 이상). 스위치 둘 다 켜졌을 때만 |

## 화면
| 자리 | 바뀐 것 |
|---|---|
| 이름(f8 13) | 「사람별 업무」 → 「이용자별 프로젝트 현황」. 웹 탭(자리 그대로), 화면 제목, 판단 기준 묶음, TV 보드 제목. 주소 `/people-work`, API 경로, 스위치 이름은 그대로 |
| 칸 한 벌(f8 12) | 칸 정의 하나에 도구별로 뺄 칸을 적음. 사람 줄, 펼친 Jira 표가 맡은 티켓, 시작일, 종료일, 기한 지남, 단계별 수와 완료율, 활동 순서. Smartsheet 시트 표는 시트, 시트 전체 완료율, 활동만(시작일과 종료일 칸 자체가 없음) |
| 시작일, 종료일 | 칸 제목 옆 「!」(마우스와 키보드 초점), 만든 날로 대신한 값 옆 작은 표시. 날짜는 이 화면의 MM.DD |
| 단계 상세 | 단계 수 단추(0 이면 없음)를 누르면 대화상자로 티켓 목록(키 링크 새 탭, 제목, 상위 작업, 단계, 시작일, 종료일, 완료한 날, 기한 지남, 우선순위, 고친 날), 50건씩 |
| TV 순환(f7 57) | 1 계정 현황, 2 사용량 현황, 3 활동 상위 프로젝트, 4 이용자별 프로젝트 현황, 5 계정 추이, 6 미사용자, 7 계정 변동. 꺼지면 4 를 빼고 당김(n / 6). 전체 모드 칸 순서와 배치는 그대로 |
| TV 전체 모드 사용량 현황 칸(f7 58) | 두 칸이 다 오면 막대 두 묶음(많은 쪽, 적은 쪽). 칸 높이에 맞추려고 HBars 에 한 줄 판(`nameWidth`)을 더하고, 기존 숫자 세 칸과 일별 그래프를 28px 요약 한 줄로 바꿈. 안 오면 칸 그대로 |

## 디자인 확인 대기
- 「!」 말풍선, 만든 날 표시, 단계 수 단추, 단계 상세 대화상자(기존 토큰과 Dialog 만 씀, 공용 Dialog 에 선택 `className` 하나 더함)
- TV 전체 모드 사용량 현황 칸의 두 묶음 배치와 기존 숫자를 요약 한 줄로 줄인 것

## 기획과 다른 곳, 확인할 것
- 실제 Jira 칸 목록 읽기(f8 12 「개발이 `/rest/api/3/field` 확인」)는 하지 않았다. 운영 인증정보로 실제 시스템에 붙는 일이라 사용자 승인 필요(0c 가 사용자에게 묻는 중). 그 대신 기본값을 비우고 확인 명령을 만들었다
- 단계 상세 목록의 칸 순서는 개발 지시서(키, 제목, 상위 작업, 단계, 시작일, 종료일, 완료한 날, 기한 지남, 우선순위, 고친 날)를 따랐다. f8 의 「모든 표가 같은 순서를 물려받는다」 와 어긋날 수 있어 기획에 묻는다
- 날짜가 MM.DD 라 해가 바뀐 기한(2027-01-15)도 01.15 로만 보인다
- TV 꺼짐에서 `?board=4` 는 경고 없이 계정 추이로 열린다. 경고는 `?board=7` 일 때만
- TV 측정에서 이번 변경 전부터 있던 것: 전체 모드 아래 줄 칸이 가장자리 선을 8px 넘음(아래 끝 1040, 선 1032), 순환 보드 머리 3px 넘침, 기존 22px 글. 이번에 고치지 않았다

## 운영 확인 필요
- 승인 뒤 `manage.py jira_start_field` 로 칸 id 와 채워진 비율을 보고 `JIRA_START_FIELD` 를 정한다. 칸 값이 날짜가 아니면 수집 회차가 오류로 남으므로 먼저 확인한다
- 설정을 켜도 다시 받은 티켓만 시작일과 상위 작업이 채워진다. 오래된 미완료 티켓은 다시 받기 전까지 만든 날로 보인다
- `JIRA_BASE_URL` 이 `api.atlassian.com/ex/jira/<cloudId>` 모양이면 티켓 링크가 브라우저에서 열리지 않는다(Jira 주의 티켓과 같은 사정)

## R12 대조
0011 뒤 `jira_issue` 에 `start_date`(date NULL), `parent_key`(varchar 50 NULL), `parent_summary`(varchar 255 NULL). 기획 erd.md(표 16개) `jira_issue` 75 ~ 77 줄과 표, 열 이름, 형이 같다.

## 배포
`docs/run.md` 15절 순서. **마이그레이션 있음**(0011, v0.0.6.7 을 아직 안 올렸다면 0008 ~ 0011 이 같이 적용됨). 스위치는 꺼진 채로, `JIRA_START_FIELD` 는 빈 채로 올린다.

## 결과
- 서버: **전체 시험(1045 + 새 53개)은 main 에서 끝까지 못 돌림**(도중에 PC 메모리 부족으로 멈춤, 멈추기 전까지 실패 표시 없음). worktree 에서 관련 묶음 286개 통과, main 에서 people work 와 jira_start_field 79개 통과. `makemigrations --check` 변경 없음, `rules/check.py` 위반 0
- 화면: vitest 715/716(알려진 실패 1, A5-31 1101px), lint, tsc, build 통과
- 웹 1440 캡처(합성): `C:/tmp/p021-v007/shots-web/`, TV 1920×1080 캡처와 측정(합성 12명): `C:/tmp/p021-v007/shots-tv/`, 사용량 칸 28px 미만 0, 48px 밖 0, 넘침 0
