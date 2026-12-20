# 디자인 v0.0.1 으로 가는 다리

화면 모양의 원본은 저장소 밖 디자인 시스템이다. 프론트엔드(f5)를 만들기 전에 기획 다리([plan-v0.0.1.md](plan-v0.0.1.md))와 함께 읽는다. 기획과 디자인은 버전을 따로 올린다.

- 출발점: `C:\ai-cortex\agent\projects\P021-jira-smst-dashboard\design\specs\v0.0.1-서버이관\system.md` (층 · 규칙 DS-R1~R13 · 쓰는 법 · 명령)
- 컴포넌트 · 패턴 명세: 같은 폴더 `components\` · `patterns\`
- 토큰 원본: 같은 폴더 `tokens\tokens.json` → 생성물 `tokens.css` · `tokens.ts`
- 참고 구현: 같은 폴더 `css\components.css`
- 미리보기: 같은 폴더 `preview.html`

## 어긋날 때

| 무엇 | 원본 |
|---|---|
| 색 · 글꼴 · 크기 · 간격 · 모서리 · 컴포넌트 모양 · 상태 표시 | 디자인 시스템 (f5 「디자인 토큰」 표와 prototype.html 보다 앞선다) |
| 보이는 값 · 문구 · 동작 · 경로 · API · 데이터 | 기획 (`concept.md` 의 순위를 따른다) |

## 가져오는 법

1. `tokens\tokens.css` · `css\components.css` · `tokens\tokens.ts` 를 `frontend/src/styles/` 로 복사한다. 복사본은 고치지 않는다.
2. 화면 값은 `var(--ds-*)` 와 `ds-*` 클래스만 쓴다.
3. 끝내기 전: `py -3.12 -I C:\ai-cortex\agent\projects\P021-jira-smst-dashboard\design\specs\v0.0.1-서버이관\tools\check_ds.py --target frontend/src` → `0 problems`.
