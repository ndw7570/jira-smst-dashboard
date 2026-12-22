# v0.0.5.3 바뀐 점 (v0.0.5.2 `617bb25` 대비, as-built)

v0.0.5 2차 3/4. 프로젝트 오너, 진행율, 생성일과 Jira 리스크. 기획: `plan/specs/v0.0.5-이용자로그/` erd.md, f3 규칙 15, 16, f4 규칙 28, 29, f5 「v0.0.5 2차」 2, 3. 커밋 `ff0d251`, `88d277c`, 후속 `0339aae`, `5194530`, `ff89ffc`(f5 2차 12, 13, 사용자 결정). 마이그레이션 `usage` 0005 하나.

| 자리 | v0.0.5.2 | v0.0.5.3 |
|---|---|---|
| 수집: 프로젝트 정보 | 없음 | Jira: 살아 있는 프로젝트마다 `project/{id}?expand=lead`, `search/approximate-count` 둘(전체, `statusCategory = Done`) → `jira_project.lead`, `issue_total`, `done_total`. Smartsheet: `/sheets?include=ownerInfo` 를 50개씩 끝까지, 이미 아는 시트만 `ss_sheet.owner_email`, `created_at`. 리더나 소유자가 사람 목록에 없으면 소프트 삭제 상태로 만든다 |
| 생성일 | 없음 | Jira 는 가장 이른 저장 티켓 날짜로 「추정」(`created_estimated = true`, 더 이른 티켓을 알면 앞당김, 확정값은 안 건드림). 감사 로그 확정값은 5.4. 시트는 API `createdAt` |
| 수집: Jira 리스크 | 없음 | 리스크 JQL(미완료, 기한 지남, Highest 또는 High, 또는 깃발) 결과에 `is_risk = true`, 빠진 줄은 false. 모든 티켓 검색에 `duedate`, `priority`, 깃발 칸(설정 `JIRA_FLAGGED_FIELD`, 기본 `customfield_10021`)을 더해 저장 |
| 수집: 숫자 | 없음 | `metric_day` 에 날마다 `open_total`, `overdue_open`, `seats_bought`, `seats_remaining`(applicationrole `jira-software`). 그 역할이 없으면 오류 로그를 남기고 두 줄만 뺀다 |
| API | - | tree 단위 노드, quiet, unit 에 `owner`, `progress`(Jira 만, 전체 0 이면 null), `created`, `first_activity`(기록 시작 이하면 `before_history`). dashboard 에 `risk_jira`(기한 오름차순, 기한 없음 뒤, 요약 100자, `status`, `updated`, `url` 포함)와 `risk_jira_total`(가장 최근 `metric_day`). 기간 무관. TV 응답은 그대로 |
| 웹 프로젝트 현황 | 활동, 참여자 | + 오너(실명, 없으면 「-」), 진행율 「63%」 + 작은 막대(Smartsheet 와 0건은 「-」, 정렬 가능). 상세 패널에 「생성 2026-03-14 (추정)」, 「2026-11-18 이전부터 사용」 |
| 웹 활용 현황 | 넷째 줄 왼쪽 비어 있음 | Jira 리스크 표: 머리 「리스크 티켓 n」 + 「기한 지난 미완료 n (MM-DD 기준)」, 프로젝트, 티켓(새 창 링크), 담당자, 기한, 지난 일수, 우선순위, 깃발. 6줄 + 「전체 보기」, 줄 → 패널 |
| 판단 기준 | - | 「Jira 리스크」, 「기한 지난 미완료」 정의 |
| 이용자별 현황(후속, 나비 배치) | 거울 표, 최대 1,100px | 가로 100%. 열 Jira 상태, 최근 활동, 건수, 활동 막대 ┃ 이름 ┃ Smartsheet 활동 막대, 건수, 최근 활동, 상태. 글자 열 px 고정(상태 92, 최근 활동 96, 건수 72, 이름 170), 남는 폭은 막대 두 열이 반씩. 막대는 이름 쪽에서 바깥으로, 길이 = 건수 ÷ 기준, 기준 = 그 도구 상위 5% 지점(그 도구 계정이 있는 사람의 건수, 0 포함, 오름차순 nearest-rank ceil(0.95 × n) 번째, 필터 무관, 0 이면 최대로 대신하고 범례도 「최대 n건」, 최대도 0 이면 막대 없음). 기준을 넘으면 꽉 채우고 바깥 끝 2px 진한 끝표시(「기준 넘음」). 범례 「Jira 막대 100 = 상위 5% 지점 n건」. 높이 14px, 0 은 연한 짧은 표시, 계정 없음은 빈 칸, 0 이 아닌 작은 값은 최소 2%. 120일 넘은 최근 활동 경고색. 이름 칸은 펼치기 화살표를 왼쪽 끝에 고정하고 이름도 왼쪽 정렬(머리글 「이름」 은 가운데). 1024px 아래는 막대 없이 1차 순서, 도구 하나면 이름 첫 열. 펼친 보조 줄은 5.2 그대로. PDF 표는 막대 없음. 합성 200명 측정(1440, 1920): 막대 두 열 폭 같음, 열 경계 일치, 1000 폭 막대 0. 1440: 기준 Jira 46건(182명 중 9명 넘음), Smartsheet 101건(72명 중 2명), 막대 길이 = 건수 ÷ 기준 어긋남 0, 화살표 x 모든 줄 같음 |
| 개요 수집 상태 띠(후속) | 로그인 기록 절 위 | 개요 맨 아래(관리자는 로그인 기록 절 바로 아래) |
| PDF 보고서 | - | 활용 현황에 Jira 리스크 10줄, 프로젝트 현황에 오너와 진행율, 오너와 담당자 이름 가림 |

## 남은 것
- `jira_issue.issue_key`(varchar 50), `summary`(varchar 255) 는 리스크 표의 티켓 키와 요약에 필요해 더했고, 기획이 erd.md 에 같은 두 칸을 더했다(2026-12-22).
- `JIRA_FLAGGED_FIELD` 기본 `customfield_10021` 은 기획이 실제 Jira `/rest/api/3/field` 로 확인했다.
- 추정 생성일은 우리가 가진 티켓(최근 30일 갱신분, 증분, 리스크)으로만 정해 실제보다 늦을 수 있다. 5.4 감사 로그로 확정한다.
- 프로젝트 표의 「상태 띠」 열(f5 2차 2)은 design 표가 두 열만 말해 넣지 않았다.
- 나비 배치 보조 줄 이름 칸의 「계정 n개」 는 넣지 않았다(응답에 사람별 계정 수가 없음, 서버를 안 건드리는 후속이라). 막대 배치의 건수 머리글은 72px 에 맞춰 「건수」(화면 읽기는 「Jira 건수」).

## 배포
`docs/run.md` 15절. 새 설정 `JIRA_FLAGGED_FIELD`(`.env.example`).

## 결과
백엔드 912 통과, 실패 0(5.2 위에 얹은 뒤 Postgres). 규칙 검사 위반 0, `makemigrations --check` 변경 없음. 화면 506 중 505 통과(후속 뒤)(실패 1 = 알려진 1101px), lint, tsc, build 통과. 옛 보드 이름 0.

R12 대조: `jira_project` 4칸, `jira_issue` 4칸, `ss_sheet` 2칸, `metric_day` 5칸이 erd.md 와 같다. `issue_key`, `summary` 두 칸은 처음에 스키마에만 있었고 기획이 erd.md 에 더해 맞췄다. ERD 에 표시가 없는 것은 `is_risk` 부분 인덱스 하나.
