# 공용 프레임 미달 대장 (frame-gaps)

기준은 `frame-spec.md`, 의도는 `frame-intent.md`. 이 파일은 검사 항목별 현재 상태만 적는다. 근거는 2026-12-15 HTTP 스모크(29개 중 28 통과) · 독립 리뷰 · 테스트 210개 · 35개 항목 재평가.

상태: 통과 / 미달 / 미확인(아직 검사 안 함). 「재현」은 실제로 실행해 확인한 것, 「추론」은 코드를 읽고 판단한 것.

| ID | 등급 | 상태 | 근거 | 해결 방향 | 순서 |
|---|---|---|---|---|---|
| F-A2 | 필수 | 통과 2026-12-15 | `test_frame_settings.test_production_tables_start_empty` | - | 1 |
| F-A3 | 필수 | 통과 2026-12-15 | `test_production_has_no_sample_app` · `test_debug_installs_the_sample_app` · `test_urls_skip_sample_when_not_installed` | - | 1 |
| F-B1 | 필수 | 통과 2026-12-15 | 규칙 DEP-1 · DEP-3(`rules/check.py`), `test_rules` 로 고정 | - | 8 |
| F-B2 | 권장 | 통과 2026-12-15 | 규칙 DEP-2(입구 셋), `test_rules` 로 고정 | - | 8 |
| F-B3 | 필수 | 통과 2026-12-15 | `ConfigIsSeparateFromCoreTest` 2개. settings · settings_test · urls · wsgi · asgi 를 `config/` 로(git mv), manage.py · Dockerfile · .coveragerc 수정 | - | 6 |
| F-C1 | 필수 | 통과 | 기존 테스트 | - | - |
| F-C2 | 필수 | 통과 2026-12-15 | `test_no_tier_passes_an_empty_table`(`has_role` 이 빈 표를 먼저 거부) | - | 2 |
| F-C3 | 필수 | 통과 2026-12-15 | `test_schema_access` 2개(`SERVE_PERMISSIONS` 로그인, 세션 로그인도 허용) | - | 2 |
| F-C4 | 필수 | 통과 2026-12-15 | `DeployCheckIsCleanTest`(합성 운영 환경 `check --deploy --fail-level WARNING` 0건) · `HstsPreloadIsOptInTest` 2개 | - | 9 |
| F-C5 | 필수 | 통과 2026-12-15 | `test_no_private_ip_or_account_id`(git 기록의 옛 값은 확인 안 함) | - | 1 |
| F-D1 | 필수 | 통과 2026-12-15 | `SoftDeleteEveryPathTest` 5개(인스턴스 · 쿼리셋 · CASCADE 없음 · admin · `hard_delete`) | - | 2 |
| F-D2 | 필수 | 통과 2026-12-15 | `WritesIgnoreDeleteModeTest` 2개(GET · HEAD · OPTIONS 만 모드 받음) | - | 2 |
| F-D3 | 필수 | 통과 2026-12-15 | `DeletedRowsNeedPermissionTest` 4개, 권한 없으면 403(조용히 무시 안 함) | - | 2 |
| F-D4 | 필수 | 통과 2026-12-15 | `LockedUpdateTest` 3개. 뷰셋 `lock_on_write`(행 잠금 + 트랜잭션), 공용 시리얼라이저는 바뀐 칸만 저장 | - | 3 |
| F-D5 | 필수 | 통과 2026-12-15 | `test_audit_failure_rolls_back_the_delete` | - | 3 |
| F-D6 | 필수 | 통과 2026-12-15 | `test_audit_immutable` 4개(모델 · 쿼리셋). admin 에는 등록하지 않음 | - | 3 |
| F-D7 | 권장 | 통과 2026-12-15 | `UniqueAmongLiveRowsTest` 2개. sample 분류 코드는 살아 있는 행끼리만 고유(조건부 제약, 0001 안에서 수정) | - | 4 |
| F-E1 | 필수 | 통과 2026-12-15 | `DeclaredQuerysetIsKeptTest` 4개. 쿼리셋에서 `for_mode` 를 바로 씀 | - | 3 |
| F-E2 | 필수 | 통과 2026-12-15 | `WriteSerializerContractTest` 2개(`write_serializer_class`) | - | 3 |
| F-E3 | 필수 | 통과 2026-12-15 | `BadFilterValueIs400Test` 3개. 잘못된 값은 그 조건 이름과 함께 400 | - | 4 |
| F-E4 | 필수 | 통과 2026-12-15 | `FrameSettingsCheckTest` 2개. 시스템 검사 users.E002(역할 형식). 결정 칸 검사 E001 은 F-F8 로 장치가 없어져 삭제 | - | 4 |
| F-E5 | 필수 | 통과 2026-12-15 | `RolesAreReadPerRequestTest` 2개. `ALL_ROLES` 는 읽을 때마다 settings 를 봄 | - | 4 |
| F-E6 | 권장 | 통과 2026-12-15 | `SchemaIsCleanTest` 2개(`spectacular --validate --fail-on-warn` 경고 0, JWT 표시). `users/schema.py` 인증 확장, APIView 3개 `extend_schema` | - | 7 |
| F-E7 | 필수 | 통과 2026-12-15 | `test_only_the_soft_delete_family_is_shared`. 6개 삭제 | - | 6 |
| F-E8 | 필수 | 통과 2026-12-15 | `TwoFilterStylesTest` 3개(FILTER_FIELDS · filterset_class · 모르는 조건 400). 규칙 문장은 DSL(F-J1) | - | 6 |
| F-E9 | 필수 | 통과 2026-12-15 | `SelectListTest` 2개. sample 은 `select_list = ("category",)` 로 선언 | - | 6 |
| F-E10 | 권장 | 통과 2026-12-15 | `OptionsViewTest` 6개. `?view=options` + `option_fields`, DB 는 그 칸만 읽음 | - | 6 |
| F-F1 | 필수 | 통과 2026-12-15 | 재발급 외에 잠금 · 삭제 · 역할 변경도 낮은 등급만(`can_manage` 엄격, 시스템 관리자끼리 예외). `test_same_tier_is_refused` · `test_a_peer_admin_cannot_be_removed` 등 | - | 2 |
| F-F2 | 필수 | 통과 2026-12-15 | `LastSystemAdminTest` 3개(플래그 계정 · 잠긴 계정 · 행 잠금) | - | 3 |
| F-F3 | 필수 | 통과 | 스모크: 로그아웃 뒤 refresh 401, 기존 테스트 | - | - |
| F-F4 | 필수 | 통과 2026-12-15 | `test_a_token_stops_working_once_the_temp_password_expires`(인증 클래스에서 401) | - | 3 |
| F-F7 | 필수 | 통과 2026-12-15 | `test_there_are_exactly_four_tiers_in_rank_order` · `test_an_operator_grants_no_tier`, 최고관리자 · 개발자 권한은 관리자로 | - | 1 |
| F-F8 | 필수 | 통과 2026-12-15 | `AnonymizeInsteadOfDeleteTest` 7개 · `NoHardDeletePathTest` 2개. 결정 칸 장치(ACCOUNT_DECISION_COLUMNS · users.E001)는 쓸 일이 없어져 삭제 | - | 11 |
| F-F9 | 필수 | 통과 2026-12-15 | `SystemAdminInDjangoAdminTest` · `AdminReadOnlyMiddleware`(누구나 읽기 전용, 로그인 · 로그아웃만 열림). 2차 리뷰 3번(admin 으로 마지막 시스템 관리자 잠금) 해소 | - | 12 |
| F-F10 | 필수 | 통과 2026-12-15 | 감사 detail 은 `#번호`(test_tier · test_password_reset · test_account_delete) | - | 12 |
| F-G2 | 필수 | 통과 2026-12-15 | `ProxyCountIsConfiguredTest` 3개. 운영은 `DJANGO_NUM_PROXIES` 없으면 시작 안 됨, DEBUG 는 0 | - | 7 |
| F-G4 | 권장 | 통과 2026-12-15 | `UnpagedListIsCappedTest` 6개. `NO_PAGE_MAX_ROWS`(기본 1000) 넘으면 400 TOO_MANY_ROWS, 선택 목록 · 뷰 단위 페이지 끔도 적용 | - | 7 |
| F-H1 | 필수 | 통과 2026-12-15 | `DotEnvSwitchTest` 3개, `DJANGO_READ_DOT_ENV` | - | 1 |
| F-H2 | 필수 | 통과 2026-12-15 | Docker postgres:16(로컬 127.0.0.1, 합성 데이터)에서 전체 314 통과. `TEST_DATABASE_URL` 로 전환. 처음 돌렸을 때 F-F2 잠금이 PG 에서 500(외부 조인 + FOR UPDATE) → 하위 쿼리로 고침 + `test_the_locked_count_has_no_outer_join` | - | 9 |
| F-H3 | 필수 | 통과 2026-12-15 | 1 ~ 9묶음 고친 항목 전부 되돌림 점검(되돌리면 실패, 복구 후 통과). 스크립트 `C:/tmp/p018check/revert_b*.py`(저장소 밖) | 되돌림 점검을 저장소 안 스크립트로 옮길지는 10묶음에서 | 매번 |
| F-I1 | 필수 | 통과 2026-12-15 | sample 의 `get_queryset` · `get_serializer_class` 덮어쓰기 제거, 쿼리 수 테스트 유지 | - | 3 |
| F-J1 | 필수 | 통과 2026-12-15 | `rules/frame-rules.toml` + `rules/check.py`(DEP-1~3 · LAY-1~4 · VIEW-1~4 · RES-1 · CODE-1), `test_rules` 20개(저장소 위반 0, 규칙별 위반 잡기) | - | 10 |
| F-J2 | 권장 | 통과 2026-12-15 | 규칙 파일 `[start]` + 프로젝트 TOC 첫 안내 줄(README 안 만듦) | - | 10 |
| F-J3 | 권장 | 통과 2026-12-15 | LAY-1(도메인 앱은 하위 폴더 필수) · LAY-3(틀 모듈 500줄 넘으면 폴더로). users/views.py 348줄이라 지금은 그대로 | - | 10 |
| F-K1 | 필수 | 통과 2026-12-15 | `SuccessShapeTest` 4개 · `ErrorShapeTest` 17개. 뷰셋 · 토큰 뷰는 `EnvelopeMixin`, 목록 · 페이지 · 생성 모두 같은 봉투 | - | 5 |
| F-K2 | 필수 | 통과 2026-12-15 | `CodeTableTest`. 표는 `core/errors.py`, 업무 앱은 `errors.add()` 로 줄 추가(겹치면 시작 시 ValueError) | - | 5 |
| F-K3 | 필수 | 통과 2026-12-15 | `core/exceptions.frame_exception_handler`. 처리 못 한 예외는 로그를 남기고 SERVER_ERROR(내용 숨김), `X-Request-ID` 돌려줌 | - | 5 |
| F-K4 | 필수 | 통과 2026-12-15 | `test_default_messages_are_translatable`(`gettext_lazy`) | - | 5 |
| F-K5 | 필수 | 통과 2026-12-15 | `JosaRieulTest` 4개(숫자 1 · 7 · 8 도 ㄹ) | - | 5 |

## 순서 묶음

| 순서 | 묶음 | 항목 |
|---|---|---|
| 1 | 설정 안전 · 등급 정리 | F-H1 · F-A2 · F-A3 · F-C5 · F-F7 |
| 2 | 보안 · 삭제 | F-C2 · F-C3 · F-D1 · F-D2 · F-D3 · F-F1 |
| 3 | 무결성 · 확장 계약 | F-D4 · F-D5 · F-D6 · F-E1 · F-E2 · F-F2 · F-F4 · F-I1 |
| 4 | 입력 · 설정 검사 | F-D7 · F-E3 · F-E4 · F-E5 |
| 5 | 응답 · 에러 | F-K1 ~ F-K5 |
| 6 | 공용 부품 정리 | F-B3 · F-E7 · F-E8 · F-E9 · F-E10 |
| 7 | 운영 | F-E6 · F-G2 · F-G4 |
| 8 | 구조 검사 테스트 | F-B1 · F-B2 |
| 9 | 관문 | F-C4 · F-H2 · G-1 ~ G-5 |
| 10 | 규칙 · 안내 | F-J1 · F-J2 · F-J3 |
| 12 | 독립 리뷰 2차 결과 | F-D4 재설계 · F-D6 보강 · F-D1 PROTECT · F-F9 · F-F10 · F-G4 탈출구 |
| 11 | 독립 리뷰 1차 결과 | F-F1 확대 · F-F8 · F-F9 · 리뷰 결함 6건(아래 결정 기록) |

## 결정 기록

| 날짜 | 항목 | 결정 |
|---|---|---|
| 2026-12-15 | F-F7 | 등급은 일반사용자 · 관리자 · 시스템 관리자 셋. 최고관리자 · 개발자는 과하다(사용자) |
| 2026-12-15 | 마이그레이션 | 틀의 마이그레이션은 앱마다 0001 하나로 둔다. 모델을 바꾸면 0002 를 쌓지 않고 0001 을 다시 만든다(운영 DB 가 생기기 전까지, 사용자) |
| 2026-12-15 | F-C2 | 「아무도 못 씀」(빈 허용 표)은 관리자도 막는다(사용자) |
| 2026-12-15 | F-F5 | 작성자 · 승인자는 도메인이 동적으로 처리, 틀은 구분하지 않는다(사용자) |
| 2026-12-15 | 범위 | 틀은 모양과 계약만. 정책이 갈리는 곳은 자리 + 기본값, 쓰는 법은 sample(사용자 「지나치게 구체적인 것 빼기」) |
| 2026-12-15 | 제외 | F-A1 · F-F6 · F-G1 · F-G3 · F-I2 제외(35개 재평가) |
| 2026-12-15 | 응답 · 에러 | 에러 코드는 문자열 + 숫자, 메시지는 한국어 기본 + 번역 가능(사용자) |
| 2026-12-15 | 원칙 | 원칙 6개 확정(사용자) |
| 2026-12-15 | 결함 | 결함은 전부 고친다. 미루는 것은 결함이 아닌 새 기능뿐(사용자) |
| 2026-12-15 | F-F7 | 최고관리자 · 개발자의 권한(비밀번호 재발급 · 전체 역할)은 관리자가 넘겨받음. 감사의 「시스템」 기록은 시스템 관리자만 |
| 2026-12-15 | F-F7 | 운영자 등급 추가(일반사용자와 관리자 사이, 사용자). 계정 관리 권한 없음, 업무 앱이 `at_least` 로 씀 |
| 2026-12-15 | F-C4 | HSTS preload 는 `DJANGO_HSTS_PRELOAD=True` 로만 켠다. 꺼 둔 경우에만 security.W021 하나를 숨긴다(사내 시스템은 브라우저 공개 목록 등록이 필요 없고 되돌리기 어려움, 사용자) |
| 2026-12-15 | F-J2 | README 대신 TOC + 규칙 파일(repo.R13, 앞선 「README 유지」 판정 정정) |
| 2026-12-15 | 리뷰 1차 | 고위험 3 · 중위험 3 · 저위험 2. 결정(사용자, 추천대로): 같은 등급 관리 금지 · `/admin/` 은 계정 화면만 · 계정은 잠금 + 익명화 · postgres 이미지는 틀 작업 끝까지 유지. 결함 수정: lock_on_write 쓰기 요청 전체를 트랜잭션으로(PG 실제 잠금 테스트 추가) · `is_deleted` 는 항상 읽기 전용 · 소프트 삭제가 CASCADE 하위 행까지 · 하위 코드는 HTTP 상태가 같을 때만 · 로그인 만료 401 TEMP_PASSWORD_EXPIRED · 역할 선택지 요청 시점 · 새 계정에 전체 역할 금지 |
| 2026-12-15 | 리뷰 2차 | 고위험 2(실패한 쓰기가 커밋됨 · PATCH 가 save() 계산 칸을 버림) · 중위험 다수. 결정(사용자, 추천대로): `/admin/` 은 누구나 읽기 전용 · 페이지 끈 목록은 `?page=` 탈출구 · 계정 감사 기록은 `#번호` 만. 수정: 모든 쓰기 요청을 트랜잭션으로 감싸 실패 응답이면 롤백, `lock_on_write` 기본 켬 + 잠금은 조인 없는 기본 관리자 쿼리로 먼저 · 저장은 `save()` 그대로(이전 「바뀐 칸만 저장」 방식 폐기) · 감사 기록 `base_manager_name` + 강제 INSERT · PROTECT 존중(409 IN_USE) · 1:1 하위 행 연쇄 · 세션과 토큰 신원 둘 다 검사 · makemigrations 검사 테스트 추가 |
| 2026-12-18 | 시스템 관리자 쓰기 예외 | 시스템 관리자는 쓰기가 막혀 있지만 `settings.SYSTEM_ADMIN_WRITABLE_PATHS` 에 적힌 경로(정확히 같은 경로만)는 연다. 지금은 `/api/usage/collect/full/` 하나뿐: 스펙이 전체 수집 다시 시도 요청을 시스템 관리자만 하게 해서 틀의 쓰기 금지와 부딪쳤다. 다른 쓰기는 계속 403 (`test_collect_request.FrameExceptionTests`) |
| 2026-12-20 | TV 공개 | `GET /api/usage/tv/` 는 로그인 없이 연다(`authentication_classes = []`, 권한 `TvEnabled` · `TvNetworkOnly`). 조건: 가림 · 금액 기본 없음(f7 규칙 1 · 2 · 3), `TV_ALLOWED_NETS` 밖 IP 는 403 `TV_FORBIDDEN`, `TV_ENABLED=False` 면 404 `TV_DISABLED`. IP 는 `NUM_PROXIES` 가 1 이상이면 DRF `get_ident`, 0 이면 `REMOTE_ADDR`. 저장소 검사(`NoInternalValuesInRepoTest`)는 RFC1918 블록 표기 셋만 빼고 본다 |
