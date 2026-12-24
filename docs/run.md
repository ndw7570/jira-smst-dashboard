# 실행 방법 (로컬 · 사내 서버 공통)

Jira · Smartsheet 사용 현황 대시보드 v0.0.2 를 Docker Compose 로 띄우는 순서다. 서비스는 넷이다.

| 서비스 | 하는 일 | 밖에서 여는 포트 |
|---|---|---|
| `db` | PostgreSQL 16 | 없음 |
| `web` | Django API (gunicorn) | `127.0.0.1:${WEB_PORT}` - 이 PC 에서만 |
| `collector` | 수집기 `collect --loop` (20초마다 증분, 하루 1회 전체) | 없음 |
| `frontend` | nginx + React 화면, `/api` · `/users` 를 `web` 으로 넘김 | `${FRONTEND_PORT}` |

## 1. 준비물

- PC 는 Docker Desktop, 서버는 Docker Engine 과 Docker Compose v2(`docker compose`, 띄어 쓴 명령). Podman 과 옛 `docker-compose` v1 은 쓰지 않는다
- 실제 수집 전 승인: **보안부서(전용 계정)** · **CPIO(보관 기간)**. 승인 전에는 합성 데이터로만 시험한다. 운영 데이터를 테스트에 쓰지 않는다.

## 2. `.env` 만들기

```sh
cp .env.example .env
```

`.env` 에만 실제 값을 넣는다. git 에 올리지 않고 채팅 · 문서에 붙이지 않는다. 묶음별로 채운다.

| 묶음 | 채우는 법 |
|---|---|
| 0) Compose 이름 | `COMPOSE_PROJECT_NAME` 이 DB 볼륨 이름(`<값>_pgdata`)을 정한다. 비우면 폴더 이름을 써서, 폴더 이름이 바뀌면 빈 DB 로 뜬다. 이미 띄운 서버는 `docker volume ls` 에 보이는 `<이름>_pgdata` 의 `<이름>` 을 적는다 |
| 1) 데이터베이스 | `POSTGRES_PASSWORD` 는 DB 주소(URL)에 들어가므로 영문 · 숫자 · `-` `_` 만 쓴다. `@ : / ? # %` 는 연결을 깨뜨린다 |
| 2) Django | `DJANGO_SECRET_KEY` 는 `python -c "import secrets; print(secrets.token_urlsafe(50))"` 로 만든다. `CSRF_TRUSTED_ORIGINS` 는 브라우저 주소(`http://localhost:<FRONTEND_PORT>`)와 같아야 한다 |
| 3) 첫 시스템 관리자 | 4절 참고. 비워 두면 만들지 않는다 |
| 4) Jira | 처음엔 비워 둔다(7절). `api.atlassian.com/ex/jira/<cloudId>` 주소를 쓰면 `JIRA_SITE_LABEL` 에 화면에 보일 사이트 이름을 꼭 적는다. `JIRA_FLAGGED_FIELD` 는 깃발(Flagged) 칸의 ID(비우면 `customfield_10021`). 사이트마다 다를 수 있으니 Jira 관리 화면의 사용자 정의 필드에서 확인한다. `JIRA_START_FIELD` 는 「Start date」 칸의 ID(`customfield_…`), 비우면 시작일은 모두 티켓을 만든 날이다. 운영자가 `docker compose exec web python manage.py jira_start_field` 로 칸 ID 와 최근 티켓 200건에서 채워진 비율을 보고 정한다(`--sample N` 으로 건수 바꿈, 티켓 값은 찍지 않는다) |
| 5) Smartsheet | 처음엔 비워 둔다(7절). `SMARTSHEET_WORKSPACES` 는 워크스페이스 ID 숫자를 쉼표로 잇는다(예: `111,222`). 시트 · 워크스페이스 이름 최신화와 단계별 비교의 워크스페이스 단계에 쓴다. 비우면 모든 시트가 「기타」 로 가서 시트 수가 0 으로 보인다 |
| 6) Google 로그인 | 9절. 비우면 Google 버튼이 「준비 중」 으로 보인다 |
| 7) 수집 | `COLLECT_INTERVAL_SEC` 는 양의 정수(초), `COLLECT_DAILY_AT` 은 `HH:MM` 두 자리(`03:00`, `3:00` 은 안 됨). `ACTIVITY_BACKFILL_DAYS` 는 첫 전체 수집 때 활동을 거슬러 채우는 일수(1 이상 정수, 비우면 30) |
| 8) 포트 | 10절 |
| 9) 화면 | `DASHBOARD_MAX_DAYS` 는 조회 기간 길이의 최댓값(일, 1 이상 정수, 비우면 365) |
| 11) 로그인 기록 | `LOGIN_LOG_KEEP_DAYS` 는 로그인 기록(`login_event`) 보관 일수(0 이상 정수, 비우면 365). 0 이면 기록하지 않는다. 지난 줄은 하루 1회 정리(전체 수집이 끝난 주기)에서 지운다. **운영 값은 CPIO 가 정한 일수, 정해지기 전에는 0** |

설정이 비었거나 형식이 틀리면 수집기는 멈추지 않고 그 도구 회차를 「설정 없음: <키>」 또는 「설정 형식 오류: <키>」 로 남기며, 화면 위쪽에 실패로 보인다(값은 남기지 않는다).

## 3. 띄우기

```sh
docker compose up -d --build
```

`web` 이 처음 뜰 때 DB 마이그레이션 · 캐시 표 · 첫 관리자(3묶음이 있으면)를 만든다. `collector` 는 마이그레이션이 끝날 때까지 기다린다.

브라우저로 `http://localhost:<FRONTEND_PORT>` (기본 `http://localhost:8080`) 를 연다.

**새 버전을 다른 폴더에 풀어 배포할 때**: 옛 폴더의 `.env` 를 새 폴더로 복사한 뒤 띄운다. `.env` 의 `COMPOSE_PROJECT_NAME` 이 옛 DB 볼륨을 가리키므로 폴더 이름이 달라도 같은 DB 를 쓴다. `.env` 를 새로 만들면(또는 이 값이 없으면) 새 폴더 이름으로 빈 DB 가 생긴다(운영에서 실제로 있었던 일).

## 4. 첫 시스템 관리자

둘 중 하나.

- `.env` 3묶음(`DJANGO_SUPERUSER_USERNAME` · `DJANGO_SUPERUSER_EMAIL` · `DJANGO_SUPERUSER_PASSWORD`)을 채우고 띄운다. 이미 있으면 건너뛴다. 만든 뒤에는 비워도 된다.
- 띄운 뒤 직접 만든다. 저장소 루트에서 실행하고, 아이디(회사 이메일)는 생략하면 물어본다. 비밀번호는 화면에서 입력받으므로 명령 기록 · `.env` 에 남지 않는다. docker 권한이 없는 계정이면 `sudo` 를 붙인다.

```sh
sh scripts/create-superuser.sh <아이디>
```

비밀번호는 영문 대문자, 소문자, 숫자, 특수문자 가운데 3종류 이상이면 8자 이상, 2종류 이상이면 12자 이상이어야 한다(KISA 기준에서 10자만 12자로).

## 5. 열람 계정 만들기

1. 시스템 관리자로 로그인해 `/accounts` 화면을 연다.
2. 계정을 만든다. 아이디는 **회사 이메일**로 쓴다(Google 로그인과 같은 사람으로 이어진다).
3. 등급을 **운영자** 이상으로 올린다. 운영자 아래 등급은 대시보드를 볼 수 없다.
4. 임시 비밀번호로 처음 로그인하면 비밀번호를 바꾸라는 화면이 먼저 나온다.

## 6. 연결 키 넣기

승인을 받은 전용 계정의 키만 넣는다.

1. `.env` 4묶음(Jira) · 5묶음(Smartsheet)을 채운다.
2. 컨테이너를 새 값으로 다시 만든다(`restart` 는 `.env` 를 다시 읽지 않는다).

```sh
docker compose up -d
```

3. 읽기 전용으로 연결을 점검한다. 비밀값과 사내 ID 는 출력하지 않는다.

```sh
docker compose exec web python manage.py check_connections
```

`[실패]` 줄이 있으면 그 줄의 키나 권한을 고치고 2 ~ 3 을 다시 한다.

## 7. 수집 확인

수집 주기.

- 첫 회차: 도구마다 전체 수집
- 그 뒤: 20초마다 증분, 매일 `COLLECT_DAILY_AT`(KST) 뒤 첫 회차에 전체 수집
- 전체 수집 실패: 그 도구는 30분 동안 증분만, 30분 뒤 다시 시도

활동 채우기.

- 전체 수집은 Jira 활동(`updatedBy`)을 부르지 않는다
- 첫 성공 전체 수집 뒤, 20초 주기마다 두 도구 회차가 끝나면 「활동 채우기」 회차(`collect_run.kind=fill`)가 하루치를 채운다(사람 수만큼 호출)
- 채울 날짜: [`history_from`, 어제] 중 아직 안 채운 날, 최근 날짜부터
- 채우기 실패: 30분 동안 채우기만 쉬고 증분 · 전체 수집은 계속
- 화면 위쪽: 「Jira 활동 채우는 중 · n일 남음」, 채운 기록이 없는 앞쪽은 「YYYY-MM-DD 이후 활동만」

전체 수집 다시 시도(시스템 관리자).

- 요청: `POST /api/usage/collect/full/` `{"tool": "jira" | "smartsheet"}` (화면은 수집 상태 패널의 `⋯`)
- 요청은 `collect_request` 에 한 줄 남고, 다음 주기(20초 안)에 그 도구는 하루 1회 시각 · 오늘 이미 성공 · 30분 쉼과 상관없이 전체 수집을 한다(Jira 요청은 채우기 30분 쉼도 끝낸다)
- 받으면 202, 화면 문구는 「요청됨 · 20초 안에 시작」
- 안 받으면 429 `COLLECT_WAIT` 와 `Retry-After`(초)

| 상황 | 메시지 |
|---|---|
| 대기 중 요청 있음 | 이미 요청됨 |
| 전체 수집 진행 중 | 수집 중 |
| 60초 안 재요청 | N초 뒤 다시 요청 |

- 시스템 관리자의 쓰기를 막는 틀 미들웨어는 `settings.SYSTEM_ADMIN_WRITABLE_PATHS` 에 적은 이 경로만 연다

로그 보기.

```sh
docker compose logs -f collector
```

## 8. 실제 수집 전 승인

- 보안부서: 수집에 쓰는 Jira · Smartsheet **전용 계정** 승인.
- CPIO: 수집 데이터(이름 · 이메일 · 활동 시각)의 **보관 기간** 승인.

승인 전에는 키를 넣지 않고 합성 데이터로만 시험한다.

## 9. Google 로그인 켜기

1. Google Cloud 에서 OAuth 클라이언트(웹)를 만들고, **승인된 JavaScript 원본**에 화면 주소를 등록한다. 회사 도메인의 HTTPS 주소여야 한다. IP 주소는 등록할 수 없다. 개발 중에는 `http://localhost:<FRONTEND_PORT>` 를 쓸 수 있다.
2. `.env` 에 `GOOGLE_CLIENT_ID` 와 `GOOGLE_ALLOWED_DOMAIN`(회사 도메인)을 넣는다.
3. 클라이언트 ID 는 프론트엔드 빌드에 들어가므로 프론트엔드를 다시 빌드한다. `web` 도 새 값을 읽게 다시 만든다.

```sh
docker compose up -d --build frontend web
```

## 10. 포트

- `FRONTEND_PORT`(기본 8080)가 이미 쓰이고 있으면 다른 값(예: 8081)으로 바꾸고, **`CSRF_TRUSTED_ORIGINS` 의 포트도 같이** 바꾼 뒤 `docker compose up -d` 한다.
- `WEB_PORT`(기본 8000)는 `127.0.0.1` 에만 열린다. 다른 PC 에서는 `web` 에 바로 붙을 수 없고 화면 포트(nginx)를 거친다. 로그인 시도 제한이 nginx 가 넘긴 클라이언트 주소를 기준으로 하므로, `web` 포트를 밖으로 열지 않는다.

## 11. 로컬 DB 초기화 (마이그레이션 0001 이 바뀐 뒤)

운영 DB 가 생기기 전까지 `usage` 마이그레이션은 `0001` 한 장을 고쳐 쓴다. `0001` 이 바뀐 버전을 받으면 이미 만든 로컬 DB 와 맞지 않아 `web` 이 뜨지 않거나 수집이 실패한다. 그때는 로컬 DB 를 지우고 다시 만든다.

> **주의:** 아래 명령은 DB 볼륨을 지운다. 계정 · 수집 기록이 모두 사라진다. 운영 DB 에는 절대 쓰지 않는다.

```sh
docker compose down -v
docker compose up -d --build
```

지운 뒤에는 4 ~ 5절(관리자 · 열람 계정)을 다시 한다.

## 12. TV 화면 (v0.0.4)

로그인 없이 사내망에서 여는 벽걸이 화면이다. 이름은 서버가 가리고(「김○○」 · 「K***」), 이메일은 내지 않는다.

- 주소: `http://<서버>:<FRONTEND_PORT>/tv` (일반 화면 위 막대의 「TV」 단추도 같은 주소로 같은 탭에서 연다).
- 여러 사람이 보는 TV 기기에서는 로그인하지 말고 `/tv` 주소를 직접 연다. 로그인한 탭에서 「TV」 단추로 들어가면 같은 탭이라 뒤로 가기 한 번에 가리지 않은 일반 화면이 열린다.
- 데이터는 `GET /api/usage/tv/` 하나가 준다. 주소에 기간이 없으면 최근 30일, `/tv?from=YYYY-MM-DD&to=YYYY-MM-DD` 로 열면 그 기간(최대 `DASHBOARD_MAX_DAYS` 일, 잘못된 기간은 400 `INVALID_PERIOD`). 비교는 바로 앞 같은 길이 기간. 웹 「TV」 단추는 고른 기간을 붙여 열고, TV 의 W 키는 그 기간을 웹으로 가져간다. 60초마다 다시 받고, 180초 넘게 못 받으면 빨간 「데이터 멈춤」 띠가 뜬다(그동안 마지막 화면은 그대로 둔다). 단 404(TV 꺼짐) · 403(사내망 밖)이 오면 이미 띄운 화면도 지우고 「찾을 수 없음」 · 「TV 화면은 회사 네트워크에서만 열립니다」 를 보인다.
- nginx 앞에 다른 프록시 · 로드밸런서가 하나 더 있으면 `DJANGO_NUM_PROXIES` 를 그 수만큼 늘린다. 안 늘리면 사내망 검사가 단말 IP 대신 그 프록시의 내부 IP 만 보고 모두 통과시킨다. 설치 뒤 `docker compose logs frontend` 의 접속 IP 가 실제 단말 IP 인지 확인한다.

`.env` 설정 (바꾼 뒤 `docker compose up -d web` 으로 `web` 을 다시 띄운다):

| 키 | 기본 | 뜻 |
|---|---|---|
| `TV_ENABLED` | `True` | `False` 면 `/api/usage/tv/` 가 404, `/tv` 는 「찾을 수 없음」, 「TV」 단추가 사라진다 |
| `TV_ALLOWED_NETS` | 비움 = `10.0.0.0/8,172.16.0.0/12,192.168.0.0/16,127.0.0.0/8` | 열어 줄 사내망 CIDR(쉼표). 밖이면 403, `/tv` 는 「TV 화면은 회사 네트워크에서만 열립니다」 만 보인다. 주소는 nginx 가 넘긴 `X-Forwarded-For` 를 `DJANGO_NUM_PROXIES` 기준으로 읽는다 |
| `TV_SHOW_MONEY` | `False` | `True` 이고 단가 둘이 다 있을 때만 보드 4 에 금액을 그린다(보안부서 확인 뒤). 아니면 보드 4 는 「계정 정리」(계정 수만) |
| `TV_SEAT_PRICE_JIRA` · `TV_SEAT_PRICE_SMARTSHEET` | 비움 | 계정 1개를 한 달 쓴 단가(원, 양의 정수). 응답에는 단가가 나가지 않는다 |

주소 뒤 쿼리:

| 쿼리 | 예 | 뜻 |
|---|---|---|
| `board` | `?board=3` | 그 보드 하나에 고정(1~6) |
| `boards` | `?boards=1,2,3` | 그 보드들만 순서대로 순환 |
| `interval` | `?interval=45` | 순환 간격(초, 5 이상, 기본 30) |
| `view` | `?view=all` | 합본(여섯 보드 핵심을 한 화면). 순환은 멈추고 60초 갱신만 돈다 |
| `fit` | `?fit=fill` | 화면을 꽉 채운다(비율이 다른 화면에서는 위아래가 잘린다). 없으면 1920 × 1080 비율 그대로 가운데 맞춤 |

잘못된 값은 무시하고 기본값으로 돈다(브라우저 콘솔에 경고). 키: ← → 넘기기(`?board=N` 고정이면 안 바뀐다) · 스페이스 멈춤/재개 · A 순환 ↔ 합본 · F 전체 화면. 운영체제의 「움직임 줄이기」 가 켜져 있으면 전환 효과 없이 바뀐다(화면을 띄운 채 바꿔도 바로 따른다).

## 13. v0.0.3 으로 되돌리기 (롤백)

순서를 지킨다. v0.0.3 코드에는 마이그레이션 `0004` 파일이 없어서, 코드를 먼저 되돌리면 `0004` 를 거꾸로 돌릴 수 없다.

> **주의:** `docker compose down -v` 는 쓰지 않는다(DB 볼륨이 지워진다).

1. **TV 끄기.** `.env` 에 `TV_ENABLED=False` 를 넣고 `docker compose up -d web`. 코드를 안 되돌리고 TV 만 끄려면 여기서 멈춘다.
2. **(아직 v0.0.4 컨테이너에서) 수집 멈추기 · 마이그레이션 역방향.** 수집이 돌면 그사이 `changed` 줄을 넣다가 옛 제약에 걸리므로 `collector` 를 먼저 멈춘다(3단계 `up -d --build` 가 다시 띄운다).

   ```sh
   docker compose stop collector
   docker compose exec web python manage.py migrate usage 0003
   ```

   계정 변동 중 `changed`(수정) 줄을 지우고 `kind` 제약을 `added` · `removed` 둘로 되돌린다. 지운 줄 수는 `web` 로그가 아니라 이 명령을 친 터미널에 경고로 찍힌다.
3. **v0.0.3 으로 교체 · 다시 빌드.** 보관한 v0.0.3 서버 zip 을 풀어 덮어쓰거나(`.env` 는 그대로 둔다) git 으로 `git checkout v0.0.3` 한 뒤

   ```sh
   docker compose up -d --build
   ```

   v0.0.3 에는 `TV_*` 설정이 없으므로 `.env` 에 남아 있어도 쓰이지 않는다.

## 14. 숫자 정합성 검사 · 합성 데이터 (v0.0.4 검증)

2026-12-21 롤백(`45ca81e` 앱 코드로)에서 `check_integrity` · `seed_synthetic` 명령과 `SEED_SYNTHETIC_ALLOWED` 설정을 뺐다. 불변식 검사는 시험으로만 돈다: `manage.py test usage.tests.test_integrity`(검사 코드 `usage/tests/integrity.py`, 합성 벌 `usage/tests/synthetic.py`). 운영에 올리는 판은 `45ca81e` zip(`jira-smst-dashboard-v0.0.4-server-45ca81e.zip`) 그대로다. 되돌리는 길은 13절.

## 15. v0.0.5.2 부터 올리기 (마이그레이션 있음)

v0.0.5.2(`users` 0002 `login_event`), v0.0.5.3(`usage` 0005) 처럼 마이그레이션이 든 zip 은 이 순서로 올린다. `web` 이 뜰 때 `migrate` 를 스스로 돌린다(`backend/docker/entrypoint.sh`).

1. **백업.** 수집기를 멈추고 DB 를 파일로 받는다.
   ```
   docker compose stop collector
   docker compose exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' > backup-$(date +%Y%m%d-%H%M).dump
   ```
   파일 크기가 0 이 아닌지 본다. 백업 파일에는 개인정보가 들어 있으니 서버 밖으로 옮기지 않고, 보관과 삭제는 보안 규정을 따른다.
2. **교체와 마이그레이션.** 새 zip 을 풀어 코드만 바꾸고(`.env` 는 그대로) `docker compose up -d --build`. `docker compose logs web` 에 마이그레이션 오류가 없는지 본다.
3. **확인.** `docker compose exec web python manage.py showmigrations users usage` 에서 새 번호에 `[X]` 가 붙었는지, 화면이 열리는지, `docker compose logs collector` 가 다시 도는지 본다.
4. **설정.** `LOGIN_LOG_KEEP_DAYS` 는 CPIO 가 보관 일수를 정하기 전에는 `0`(기록 안 함). 정해지면 그 수를 넣고 `docker compose up -d web collector`.

되돌릴 때는 `docker compose down -v` 를 쓰지 않는다. 1 의 백업을 `pg_restore` 로 되살리고 앞 zip 으로 바꾼다.

### v0.0.5.4 이관 확인

v0.0.5.4 는 `usage` 0006(새 표 `account_state`, `jira_audit`, `account_event` 칸 `detail`, `source`, `actor_key`)과 0007(데이터 이관: `removed` 중 사유가 `deleted` 가 아닌 줄 → `changed`, 사유 없는 `changed` → `seat_changed`)을 돌린다. 마이그레이션은 바꾸기 전 줄 수를 경고로 찍는다(`docker compose logs web`).

SQL 은 `docker compose exec -T db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "<SQL>"'` 로 친다.

1. **올리기 전(1 의 백업 뒤) 숫자 적어 두기.**
   ```sql
   SELECT kind, reason, count(*) FROM account_event GROUP BY 1, 2 ORDER BY 1, 2;
   ```
2. **올린 뒤 이관 확인.** 둘 다 `0` 이어야 하고, 전체 줄 수는 1 과 같아야 한다(이관은 줄을 지우지 않는다).
   ```sql
   SELECT count(*) FROM account_event WHERE kind = 'removed' AND reason <> 'deleted';
   SELECT count(*) FROM account_event WHERE kind = 'changed' AND reason IS NULL;
   SELECT kind, reason, source, count(*) FROM account_event GROUP BY 1, 2, 3 ORDER BY 1, 2, 3;
   ```
3. **다음 전체 수집 뒤.** 오늘 날짜 상태 줄이 도구마다 있고, 감사 로그가 쌓였는지 본다. 감사 로그를 못 받으면 수집은 성공으로 끝나고 Jira 회차 `error` 에 「감사 로그 받기 실패」 가 남는다(Smartsheet 그룹을 못 받으면 「그룹 구성원 받기 실패」).
   ```sql
   SELECT tool, day, count(*) FROM account_state GROUP BY 1, 2 ORDER BY 2 DESC LIMIT 4;
   SELECT count(*), min(created), max(created) FROM jira_audit;
   SELECT tool, started_at, status, error FROM collect_run WHERE kind = 'full' ORDER BY started_at DESC LIMIT 4;
   ```
4. **되돌리기.** v0.0.5.4 코드가 떠 있는 동안 수집기를 멈추고 0005 로 거꾸로 돌린 뒤 v0.0.5.3 zip 으로 바꾼다. 0007 역방향은 `permission` 줄(날마다 비교와 감사 로그 모두)을 지우고, `reactivated` 를 `added` 로, 목록에서 빠진 `changed` 를 `removed` 로, 목록에 남은 `seat_changed` 를 사유 없는 `changed` 로 돌린다. 0006 역방향은 `account_state`, `jira_audit` 표와 세 칸을 지운다. 지우는 줄 수는 이 명령을 친 터미널에 경고로 찍힌다.
   ```sh
   docker compose stop collector
   docker compose exec web python manage.py migrate usage 0005
   ```
   감사 로그 원본(`jira_audit`)은 Jira 쪽에 약 90일만 남으므로, 지우기 전에 1 의 백업이 있는지 먼저 본다.
