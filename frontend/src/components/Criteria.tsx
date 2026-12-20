type Term = { term: string; line: string; more?: string };
type Group = { title: string; terms: Term[] };

const CRITERIA: Group[] = [
  {
    title: "사용 판단",
    terms: [
      { term: "활동", line: "티켓 · 행을 만들거나 고친 것", more: "댓글 · 상태 변경 포함. 티켓 · 행 1개 = 1건" },
      { term: "Jira 활동", line: "내가 등록하거나 고친 티켓", more: "담당만 된 티켓은 빠짐. 수정 · 댓글은 다음 날 반영" },
      { term: "Smartsheet 활동", line: "내가 만들거나 마지막으로 고친 행", more: "최근 30일 안에 고친 행만" },
      { term: "사용 · 미사용", line: "활동 1건 이상 = 사용, 0건 = 미사용", more: "로그인만 했으면 미사용" },
      { term: "조회 기간", line: "최근 7일 · 30일, 또는 직접 선택", more: "오늘 포함, 최대 365일" },
      {
        term: "단계 비교",
        line: "스페이스 ↔ 워크스페이스 · 프로젝트 ↔ 시트 · 티켓 ↔ 행",
        more: "Jira 스페이스와 프로젝트는 같은 것",
      },
      { term: "참여자", line: "그 스페이스 · 시트에서 활동한 사람", more: "초대 여부와 무관. 목록 밖 사람은 수만" },
      { term: "프로젝트 막대", line: "길이 = 활동 건수 · 띠 = 지금 상태 비율" },
    ],
  },
  {
    title: "계정 회수",
    terms: [
      {
        term: "계정",
        line: "Jira 배정 가능 사용자 · Smartsheet 유료 좌석",
        more: "Jira: 앱 계정 · 비활성 빠짐. Smartsheet: 초대 수락 전 포함, 비활성 · 초대 거절 빠짐",
      },
      { term: "목록 밖 활동", line: "계정 목록에 없는 사람의 활동", more: "활동 건수에만 셈" },
      { term: "직전 기간", line: "조회 기간 바로 앞, 같은 길이" },
      { term: "회수 대상", line: "직전 기간에 안 쓴 계정" },
      { term: "회수", line: "회수 대상 중 지금 없는 계정", more: "비활성 · 삭제 · 무료 전환" },
      { term: "신규", line: "직전 기간 끝에 없고 지금 있는 계정" },
      { term: "남은 대상", line: "조회 기간에 안 쓴 계정" },
      {
        term: "회수일 · 사유",
        line: "계정 목록에서 빠진 날과 그때 상태",
        more: "수집이 멈춘 날이 있으면 「~ 사이」. Smartsheet 좌석 변경은 정확한 시각",
      },
    ],
  },
  {
    title: "수집",
    terms: [
      {
        term: "수집 주기",
        line: "티켓 · 행 20초마다",
        more: "계정 목록 · Jira 수정 · 댓글은 매일 1회(전날까지)",
      },
      { term: "데이터 보관", line: "서버에만 저장", more: "브라우저에는 저장하지 않음" },
    ],
  },
];

export function Criteria({ expanded = false }: { expanded?: boolean }) {
  return (
    <div className="flex flex-col gap-4">
      {CRITERIA.map((group) => (
        <section key={group.title} aria-label={group.title}>
          <h3 className="text-xs font-semibold text-gray-500 dark:text-gray-400">{group.title}</h3>
          <dl className="divide-y divide-gray-200 dark:divide-gray-800">
            {group.terms.map(({ term, line, more }) => (
              <div key={term} className="grid gap-1 py-2.5 sm:grid-cols-[10rem_1fr] sm:gap-4">
                <dt className="font-semibold">{term}</dt>
                <dd className="text-sm text-gray-700 dark:text-gray-300">
                  {more ? (
                    <details open={expanded} className="group">
                      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 [&::-webkit-details-marker]:hidden">
                        <span>{line}</span>
                        <span aria-hidden className="text-gray-400 group-open:rotate-180">
                          ⌄
                        </span>
                      </summary>
                      <p className="mt-1 text-gray-500 dark:text-gray-400">{more}</p>
                    </details>
                  ) : (
                    <p>{line}</p>
                  )}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
    </div>
  );
}
