# v0.0.4 최종 기획안 (as-built, 2026-12-21)

기준: HEAD `3ef6988`, 앱 코드 = `45ca81e` = 운영 zip `jira-smst-dashboard-v0.0.4-server.zip`. 근거는 코드이고 기획 문서(`plan/specs/v0.0.4-TV대시보드/`)는 대조에만 썼다. 둘이 다른 자리는 코드대로 적고 **[기획 문서와 다름]** 을 달았다(기획: … / 코드: …).

| 순서 | 파일 | 내용 | 다름 표시 |
|---|---|---|---|
| 1 | [1-concept.md](1-concept.md) | 용어 · 판정 규칙 · 기준일 · 사람 합치기 · 가림 | 1 |
| 2 | [2-api.md](2-api.md) | dashboard · unit · day · tv · collect · users 경로 · 파라미터 · 응답 칸 | 2 |
| 3 | [3-screens-web.md](3-screens-web.md) | 웹 화면 한 쪽씩(개요 · 사람별 · 프로젝트별 · 활용 · 판단 기준 · PDF · 로그인 · 계정 관리) | 8(그중 1 은 같은 내용 반복) |
| 3 | [3-screens-tv.md](3-screens-tv.md) | TV 보드 6장 · 합본 · 순환 · 갱신 · letterbox · fit | 3 |
| 4 | [4-collect-config.md](4-collect-config.md) | 수집 · 스케줄 · 실패 표시 · `.env` · docker compose · 되돌리는 길 | 2 |
| 5 | [5-known-limits.md](5-known-limits.md) | 알려진 한계(고치지 않음) | 0 |
| 6 | [6-rollback-schema-tests.md](6-rollback-schema-tests.md) | 되돌린 커밋과 그 기획 문서 자리 · API 차이 · 스키마 · 시험 | 0(장 자체가 차이 목록) |

같은 차이가 두 파일에 나오는 것: `total` · `idle_bins` 없음(2 · 3-web), `reclaimed_months` 정의(2 · 3-tv). 겹침을 빼면 다른 자리는 13곳이다.

확인 못 한 것: 「증감 과장」의 뜻(기획 문서 · 검증 보고서 · 코드 어디에도 정의 없음, 5 장), `from` · `to` 중 하나만 준 요청을 서버가 어떻게 다루는지(3-web).
