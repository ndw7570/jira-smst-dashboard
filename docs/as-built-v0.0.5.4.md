# v0.0.5.4 바뀐 점 (v0.0.5.3 `7084425` 대비, as-built)

v0.0.5 2차 4/4(마지막). 커밋 `f051699`, `c0b04b3`. 계정 상태 저장, 계정 변동 다시 나누기와 기존 기록 이관, Jira 감사 로그, TV 이유별 숫자와 산 계정 수. 기획: `plan/specs/v0.0.5-이용자로그/` concept.md 「계정 변동 매핑」, erd.md, f3 규칙 12 ~ 14, f4 규칙 27, f5 「v0.0.5 2차」 1, f7 규칙 26, 28. 마이그레이션 `usage` 0006(스키마), 0007(데이터 이관, 역방향 있음).

| 자리 | v0.0.5.3 | v0.0.5.4 |
|---|---|---|
| 계정 상태 저장 | 없음 | 새 표 `account_state`: 전체 수집마다 도구별 오늘 줄(목록 밖 포함, Jira 앱 계정과 소프트 삭제 제외, Smartsheet 는 플랜 사용자 전부). 같은 날 다시 돌면 지우고 다시. 403 대체 회차는 안 씀 |
| 변동 분류 | 생성 = 목록에 들어옴, 수정 = Smartsheet 계정 종류 변경만, 삭제 = 목록에서 빠짐 | 생성(`added`) = 처음 보는 계정, 수정(`changed`) = 계정은 남고 상태가 바뀐 것(이유 `reactivated`, `inactive`, `unassigned`, `declined`, `seat_changed`, `permission`, `other`), 삭제(`removed`, 이유 `deleted`) = 실제로 사라진 것. 권한 변경은 Jira `active`, `assignable` 과 Smartsheet 권한 칸 4개, 그룹을 전날과 비교(`detail` 예 「admin: false → true」). 한 사람 하루 한 줄: 목록 변화 > 감사 로그 권한 > 비교 권한 |
| `account_event` 칸 | kind, reason | + `detail`, `source`(snapshot / audit), `actor_key`(`changed_at` 은 전부터 있음). reason 8값 |
| 기존 기록 이관(0007) | - | `removed` 중 사유가 inactive, unassigned, declined, seat_changed, other 인 줄 → `changed`. 사유 없는 옛 `changed`(목록에 남은 계정 종류 변경) → `seat_changed`. 바꾸기 전 줄 수를 출력. 역방향: permission 줄 삭제, reactivated → added, 그날 목록에 없는 changed → removed, 목록에 남은 seat_changed → 사유 없음 |
| Jira 감사 로그 | 없음 | 새 표 `jira_audit`. `auditing/record` 를 마지막 받은 시각 + 1초부터(첫 실행은 남은 전부, 약 90일) offset 끝까지, 이미 있는 id 는 건너뜀. 「User updated」 중 바뀐 칸이 이름과 이메일뿐이면 거름. 비밀 칸(password, token, secret, credential) 값은 비움. 「User added to group」 등은 `changed(permission, source=audit, actor_key)`, 같은 날 비교 권한 줄을 대신함. 「Project created」 는 `jira_project.created_at` 확정(`created_estimated = false`). 실패는 그 회차 오류 |
| API | `events.by_tool` | TV `changed_by_reason`, `prev.changed_by_reason`, 최근 변동 줄 `reason, detail, source, changed_at, prev_day, actor`(가림). 웹 회수 줄 `kind, detail, source, actor`(실명). TV `seats.jira.bought`, `seats.jira.remaining`(가장 최근 `metric_day`) |
| 웹 | 회수 목록 사유 | 회수 목록에 이유 칸, detail 한 줄, 바꾼 사람. 판단 기준에 계정 변동 매핑 표, 「프로젝트」 절 「감사 로그에 없는 옛 프로젝트는 첫 티켓 날짜로 추정」 |
| TV | 흐름 그림 생성 → 수정 → 삭제 → 지금 계정 | 수정 칸 아래 이유별 숫자(28px, 0 은 뺌, 합본도). 최근 변동 줄 「12-21 김○수 수정 비활성화」. 돈 보드와 계정 정리 보드 머리에 「Jira 산 계정 n, 남은 계정 n」 |

## 기획과 다른 곳, 남은 것
- 산 계정 수: 기획은 `money.jira.seats` 이지만 운영은 `TV_SHOW_MONEY` 꺼짐이라 `money` 가 null 이 되어 안 보인다. 그래서 `seats.jira.bought`, `remaining` 으로 줬다.
- 감사 로그 `detail` 에 사람 이름을 넣지 않는다(TV 에 그대로 나감). 요약과 그룹이나 역할 이름만. `remote_address`(IP)는 erd 대로 저장(개인정보, 보관 기간은 CPIO).
- 감사 로그는 합성 응답으로만 시험했다. 실제 응답에서 확인할 것: 「Project roles changed」 에 대상 accountId 가 있는지, 그룹에서 빠짐의 문구, `from` 형식.
- 운영 첫 수집은 Jira 가 남긴 약 90일 감사 로그를 받아 지난 날짜에 권한 줄이 생긴다. 지난 기간 TV 수정 숫자가 늘어난다.
- 화면 단어 검사(「활성」 은 「비활성」 안에서만)에 이유 이름 「다시 활성」 을 더했다.
- TV 최근 변동 줄은 날짜만 그린다(감사 시각은 응답에 있고 웹 상세 몫).

## 배포
`docs/run.md` 15절, 끝의 「v0.0.5.4 이관 확인」(이관 뒤 확인과 되돌리는 명령). 0007 은 기존 `account_event` 를 바꾸므로 백업을 꼭 먼저 한다.

## 이관 시험
`usage.tests.test_migration_0007` 4개(Postgres): 정방향, 왕복, 역방향이 기대한 줄을 만들고, 바꾸기 전 줄 수가 출력된다. 역방향에서 새 표를 지우는 것도 시험한다. 운영 DB 에는 돌리지 않았다.

## R12 대조
`account_state` 5칸(유일 day, tool, user_key), `jira_audit` 10칸, `account_event` 새 칸 `detail`, `source`, `actor_key` 와 `reason`, `kind` 가 erd.md 와 같다. erd 그림에 표시가 없는 것: `source` 기본값과 검사 제약, `account_state (tool, day)` 와 `jira_audit (created)` 인덱스.

## 결과
백엔드 963 통과, 실패 0(5.3 최신 위에 얹은 뒤 Postgres. 365일 대시보드 2초 시험은 5.4 작업 폴더에서 부하로 한 번 실패했고 여기서는 통과). 규칙 검사 위반 0, `makemigrations --check` 변경 없음. 화면 516 중 514 통과: 실패 1 은 알려진 1101px, 1 은 백엔드 시험과 동시에 돌 때만 실패한 `UnitPanel.test`「opens from a table row with Enter」(따로 두 번 돌려 통과, 부하로 봄).

## 후속 (실제 감사 로그 구조 확인 뒤)
기획 0c 가 실제 감사 로그 4,463건의 구조만 보고 알려 준 대로 고쳤다. `from` 매개변수는 어떤 형식(+0000, Z, 날짜만)으로도 걸러 주지 않아 빼고, 최신순으로 offset 을 넘기며 받다가 이미 있는 id 나 마지막 `created` 이하가 나오면 멈춘다(첫 실행은 끝까지). 「Project roles changed」 는 accountId 가 없어(objectItem `PROJECT_ROLE`, associatedItems 는 `PROJECT` 뿐, changedValues `Users` 에 이름 글자) 사용자별 변동을 만들지 않고 `jira_audit` 에 보관만 한다(이름 맞추기는 다음 버전 후보). 「User updated」 의 「Active / Inactive」 는 새 줄을 만들지 않고, 같은 사람의 snapshot `inactive` 또는 `reactivated` 줄 중 감사 기록 날(KST)이 그 줄의 「앞 저장일 다음 날 ~ 그날」 안에 들고 방향(Inactive, Active)이 맞는 것에 `changed_at`, `actor_key`, `source = audit` 를 채운다(줄이 없으면 아무것도 안 함, 같은 날 다시 돌아 줄이 새로 써져도 다시 채움). 「User removed from group」(USER accountId 있음)은 권한 변경, 「Project created」 는 그대로. 합성 픽스처를 실제 키 이름과 구조로 바꿨다(값은 합성).
