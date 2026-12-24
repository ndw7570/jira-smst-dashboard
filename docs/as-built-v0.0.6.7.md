# v0.0.6.7 바뀐 점 (v0.0.6.6 `8a76f00` 대비, as-built)

v0.0.6 「추가 3: 사람별 업무」. 한 배포. 커밋 `eb079c7`, `8ba709d`(TV), `6b8e972`, `b776d80`(웹), `e736ca3`, `4693fe7`, `3906f0f`(서버). **스키마 바뀜**: 마이그레이션 `usage/migrations/0009_people_work.py`. 기획: f8 규칙 1 ~ 8(규칙 8 이 위 규칙보다 이김), f0 환경 변수 둘, design.md 맨 위 「v0.0.6 추가 3」 표.

**개인정보**: 사람마다 일한 양을 보이는 기능이다. 스위치 둘은 기본 꺼짐이고, 운영에서 켜는 것은 CPIO 와 보안관리부서 승인 뒤(사용자 결정). 시험과 이 문서의 이름, 이메일은 모두 합성 값이다.

## 스위치
| 환경 변수 | 기본 | 켜면 |
|---|---|---|
| `PEOPLE_WORK_ENABLED` | false | 담당 티켓 채우기 JQL, 시트 담당자와 기한 열 받기, people-work API, 웹 탭 「사람별 업무」 와 판단 기준 묶음 |
| `PEOPLE_WORK_TV_ENABLED` | false | 앞의 것과 둘 다 켜졌을 때만 TV 응답 `people_work` 와 TV 보드 7 |

값은 대소문자 상관없이 `true` 만 켜짐(`True` 도 켜짐, `1`, `yes` 는 꺼짐). `.env.example` 둘에 false 로 적음. 꺼진 채 전체 수집이 돌면 `ss_sheet_person` 을 비운다.

## 서버
| 자리 | 바뀐 것 |
|---|---|
| `jira_issue.is_subtask` | 스위치와 상관없이 20초 증분이 `issuetype.subtask` 를 읽어 채움. 응답에 `issuetype` 이 없으면 그 회차가 오류로 남음(조용히 false 로 넘기지 않음) |
| 담당 티켓 채우기(f8 2, 8) | 하루 1회 전체 수집에서 스위치가 켜졌을 때만. 채우기 JQL 을 페이지 끝까지 upsert, 기존 하위 작업 id 를 true 로 바꾸는 JQL, 건수와 시간 INFO 로그, 완료인데 `status_changed_at` null 건수 로그. 실패하면 그 단계만 회차 오류 상세에 단계 이름 |
| 시트 담당자 세기(f8 3, 8) | 스위치가 켜졌을 때만 열 목록에 `level=1`, 담당자 칸이 있는 시트의 행에 `include=objectValue&level=1`. 시트마다 `ss_sheet_person` 지우고 다시 넣기, `ss_sheet.has_assignee_col`. 셀 값은 저장 안 함 |
| `GET /api/usage/people-work/` | 권한 먼저(관리자, 시스템 관리자만, 그 밖 403 `PERMISSION_DENIED`), 그다음 스위치(403 `people_work_disabled`, 40307). 기간은 `start`, `end` 와 dashboard 의 `from`, `to` 둘 다 받음. 틀린 `tool` 은 400 `INVALID_TOOL`(40008) |
| `/users/me/` | 관리자, 시스템 관리자에게만 `people_work_enabled` |
| TV 응답 | 두 스위치가 다 켜졌을 때만 `people_work`(위 10명, 가린 이름, 단위 5개와 `units_more`, key 와 email 없음) |

### Smartsheet 단계 대응 (f8 8)
| `ss_cat` | 진행 단계 |
|---|---|
| todo | 할 일 |
| done | 완료 |
| prog, hold, other | 진행 중 |

Jira 는 `status_category` new → 할 일, indeterminate → 진행 중, done → 완료. 범주 밖 값은 진행 중.

## 화면
| 자리 | 바뀐 것 |
|---|---|
| 웹 탭 「사람별 업무」 | 「이용자별 현황」 뒤, 관리자이고 `people_work_enabled` 일 때만(아니면 탭도 경로도 막음). 숫자 넷, 도구, 검색(공용 `SearchInput`), 정렬 넷, 단계 범례, 표, 여러 줄 펼침(처음 맨 윗줄), 단위 표. 표 아래 「기준」 상자는 지우고 한 줄 「용어 뜻은 판단 기준 탭에 있습니다.」(「판단 기준」 은 `/criteria` 링크, 사용자 요청 f8 규칙 10) |
| 판단 기준 | 「사람별 업무」 묶음 11줄과 담당자 칸 없는 시트 수(같은 조건일 때만) |
| 활동 문구(기획 답) | 판단 기준 「활동: 조회 기간에 만들거나 고친 티켓과 행 수(같은 것을 여러 번 고쳐도 1건). 실제로 일한 시간이 아님」 |
| PDF | 두 판 모두 「사람별 업무」 없음(시험) |
| TV 보드 7 | `people_work` 가 있을 때만 순환에서 보드 6 다음. 40초 머묾, 8초마다 사람, 한 번에 5명, 다음 차례 6 ~ 10번째. 아래 줄 「n / 7」, 점 일곱, 「사람 n / m」. 칸이 없으면 지금과 같은 여섯 보드 |
| TV 사람 커서 | 60초 갱신에서는 자리를 그대로 두고 인원이 줄어 넘칠 때만 처음 사람으로(기획 답). 새로고침은 처음부터 |
| TV 숫자 넷 | 1,000 이상이면 그 숫자만 54px(기획 답) |

## 디자인 확인 대기
- TV 보드 7 배치(목업 후보 A 바탕). 목업 30px 글자는 32px 로, 숫자 넷은 기존 `Kpi` 대신 낮은 상자, 머리 오른쪽 「활동 많은 10명」 문구는 넣지 않음, 진행 점은 기존처럼 지금 점만 밝게.

## 기획과 다른 곳, 확인할 것
- 삭제된 스페이스나 시트의 맡은 작업은 사람 합계에서도 뺌(문서는 활동 쪽만 말함). 사람 숫자를 단위 합으로 맞추려고.
- TV 대상은 기간 안 활동이 1건 이상인 사람만(맡은 작업만 있는 사람은 TV 에 안 나옴).
- 웹 기간 선택은 목업처럼 도구 줄에 따로 두지 않고 머리의 공용 기간 선택을 씀.
- 검색어 없이 사람이 0명일 때 문구 「맡은 작업이나 활동이 있는 사람이 없습니다.」 와 판단 기준 11줄 문안은 개발이 씀(기획 확인 필요).
- `?board=7` 고정에서만 스페이스와 멈춤 단추가 사람 넘김을 멈춤. 칸이 없는데 `?board=7` 이면 보드 7 을 빼고 순환하고 콘솔 경고(기획 동의).
- `ss_sheet_person.sheet_id` 에 Django 가 외래 키 기본 인덱스를 하나 더 만든다(erd 에 없음, 사소).

## 운영 확인 필요
- 담당 티켓 채우기 JQL 의 첫 실행 건수와 시간(INFO 로그 한 줄). `DASHBOARD_MAX_DAYS` 만큼 완료를 받으므로 첫 실행이 가장 길다.
- 시트 읽기에 열 둘과 `objectValue` 를 더한 뒤의 시간. 실제 Smartsheet 응답으로 확인 못 함(모의 응답만): 처음 켤 때 `ss_sheet_person` 이 채워지는지, 여러 담당자 칸 응답 모양.
- 켠 뒤 판단 기준 「담당자 칸 없는 시트 수」 가 예상과 맞는지(제목 목록에 없는 담당자 열 이름은 없음으로 잡힘).

## R12 대조
`jira_issue.is_subtask`(boolean NOT NULL 기본 false), `ss_sheet.has_assignee_col`(boolean NULL), `ss_sheet_person`(id, sheet_id → ss_sheet CASCADE, email varchar(254), row_total, done_total, doing_total, overdue_total NULL, counted_on, UQ(sheet_id, email), INDEX(email)). 기획 erd.md 와 같다(덤 인덱스 하나는 위).

## 배포
`docs/run.md` 15절 순서. **마이그레이션 있음**(`0009`). 스위치는 꺼진 채로 올린다.

## 결과
서버: main 에서 전체 1042 통과(994 + 48), makemigrations 변경 없음, 규칙 검사 위반 0. 화면: 686 중 685 통과(실패 1 = 알려진 1101px), lint, tsc, build 통과. 새 시험은 PDF 제외 시험(바꿀 코드가 없어 처음부터 통과)과 TV 인원 줄어 처음으로 돌아가는 시험 하나 밖은 구현 전에 실패 확인. TV 1920 × 1080 보드 7 스크린샷(합성 데이터)에서 가장자리 48px 밖과 잘림 0, 웹 1440 폭 스크린샷 목업과 같은 배치. 실제 브라우저 한글 입력, 실제 Smartsheet 응답은 확인 안 함.
