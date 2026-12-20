# 디자인 v0.0.2-웹TV통합 으로 가는 다리

화면 모양의 원본은 저장소 밖 디자인 시스템이다. 어느 기획 · 디자인 버전이 짝인지는 `C:\ai-cortex\agent\projects\P021-jira-smst-dashboard\versions.md`(버전 대장)에 있다. 지금 짝: 기획 v0.0.4-TV대시보드 ↔ 디자인 v0.0.2-웹TV통합.

- 출발점: `C:\ai-cortex\agent\projects\P021-jira-smst-dashboard\design\specs\v0.0.2-웹TV통합\system.md` (바뀐 것 · 규칙 DS-R1~R14 · 토큰 · 옮기는 표 · 쓰는 법)
- 부품 · 패턴 명세: 같은 폴더 `components\` · `patterns\` (각 명세의 `부품:` 줄이 이 저장소 `frontend/src` 파일을 가리킨다)
- 토큰 원본: 같은 폴더 `tokens\tokens.json` → 생성물 `theme.css` · `tokens.ts`
- 미리보기: 같은 폴더 `preview.html` (`?dark` 다크, `?tv` TV 무대만)

## 어긋날 때

| 무엇 | 원본 |
|---|---|
| 색 · 글자 크기 · 간격 · 모서리 · 부품 모양 · 상태 표시 · TV 크기 | 디자인 시스템 v0.0.2 (기획 f5 「토큰」 표 · tv.html · overview.html 의 색 값보다 앞선다) |
| 보이는 값 · 문구 · 동작 · 경로 · API · 데이터 · 보드 순서 | 기획 v0.0.4 (`concept.md` 의 순위) |

## 가져오는 법

1. `tokens\theme.css` → `frontend/src/styles/theme.css`, `tokens\tokens.ts` → `frontend/src/styles/tokens.ts` 로 복사한다. 복사본은 고치지 않는다.
2. `frontend/src/styles/app.css` 에서 `@import "tailwindcss";` 다음에 `@import "./theme.css";`, 지금 있는 색 `@theme` 블록과 `[data-theme]` 블록은 지운다.
3. system.md 「옮기는 표」 대로 클래스 · TV 상수 · ECharts 색을 토큰으로 바꾼다.
4. 끝내기 전: `py -3.12 -I C:\ai-cortex\agent\projects\P021-jira-smst-dashboard\design\specs\v0.0.2-웹TV통합\tools\check_ds.py --target frontend/src` → `0 problems` (2026-12-20 `14e3f9d` 기준 762건).
5. 반영해 커밋하면 버전 대장 4번째 줄의 개발 칸 · 상태 칸을 고친다.
