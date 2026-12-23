import { useDashboard } from "../api/dashboard";
import { usePeopleWork } from "../api/peopleWork";
import { useShowsPeopleWork } from "../auth/useMe";
import { Criteria } from "../components/Criteria";
import { Card } from "../components/ui/Card";
import { Table, TableBody, TableCell, TableHead, TableHeaderCell, TableRoot, TableRow } from "../components/ui/Table";
import { DEFAULT_MAX_DAYS } from "../period/PeriodControl";
import { usePeriod } from "../period/usePeriod";

const SHORTCUTS: [string, string][] = [
  ["A", "순환 ↔ 전체"],
  ["← →", "보드 넘기기"],
  ["스페이스", "멈춤과 재생"],
  ["F", "전체 화면"],
  ["W", "웹 화면"],
  ["?", "단축키 보기"],
];

const WORDS: [string, string][] = [
  ["계정", "돈을 내고 회수하는 단위. 미사용 계정, 해제한 계정, 계정 비용처럼 셈"],
  ["이용자", "계정을 실제로 쓰는 사람. 「계정 260 중 이용자 233명」"],
];

const JIRA_RISK_WORDS: [string, string][] = [
  ["Jira 주의 티켓", "미완료이고 기한이 지났고 우선순위가 Highest 또는 High 인 티켓, 또는 깃발 표시 티켓. 하루 1회 받는다"],
  ["기한 지난 미완료", "미완료이고 기한이 지난 티켓 전부(우선순위 무관). 숫자만 보인다"],
];

const PROJECT_WORDS: [string, string][] = [
  [
    "프로젝트 생성일",
    "Jira 는 감사 로그의 프로젝트 생성 시각, 시트는 Smartsheet 생성일. 감사 로그에 없는 옛 프로젝트는 첫 티켓 날짜로 추정",
  ],
  ["완료율", "완료 상태 티켓(시트는 행) ÷ 전체(하위 작업 제외, 시트는 상태가 있는 행). 하루 1회, Jira 는 대략 개수"],
];

const PEOPLE_WORK_WORDS: [string, string][] = [
  ["맡은 작업", "담당자가 이 사람인 Jira 티켓(하위 작업 제외)과 Smartsheet 행. Jira 는 지금 미완료이거나 조회 기간 안에 완료된 티켓"],
  ["진행 단계", "할 일, 진행 중, 완료. Jira 는 상태 범주, Smartsheet 는 상태 칸(할 일은 할 일, 완료는 완료, 진행과 보류와 기타는 진행 중)"],
  ["완료율", "완료 ÷ 맡은 작업, 정수 %(0.5 는 올림). 맡은 작업이 없으면 -"],
  ["기한 지남", "미완료이고 기한이 오늘 전. 기한 칸이 없는 Smartsheet 시트는 세지 않음"],
  ["활동", "조회 기간에 만들거나 고친 티켓과 행 수(같은 것을 여러 번 고쳐도 1건). 실제로 일한 시간이 아님"],
  ["일한 사람", "조회 기간에 활동이 1건 이상인 사람"],
  ["프로젝트", "맡은 작업이 있거나 조회 기간에 활동한 Jira 스페이스와 Smartsheet 시트. 삭제된 것은 빠짐"],
];

function sheetsLine(work: ReturnType<typeof usePeopleWork>): string {
  if (work.data !== undefined) return `${work.data.ss_sheets_without_assignee}개. 이 시트의 행은 맡은 작업에 들어가지 않습니다`;
  if (work.isError) return `불러오지 못했습니다. ${work.error instanceof Error ? work.error.message : String(work.error)}`;
  return "불러오는 중";
}

function PeopleWorkWords() {
  const period = usePeriod();
  const maxDays = useDashboard(period).data?.max_days ?? DEFAULT_MAX_DAYS;
  const work = usePeopleWork({ from: period.from, to: period.to, tool: "all" }, true);
  const words: [string, string][] = [
    ...PEOPLE_WORK_WORDS,
    ["완료 티켓 범위", `최근 ${maxDays}일 안에 완료된 것만 받습니다`],
    ["지금 미완료", "고른 기간과 상관없이 지금 기준"],
    ["Smartsheet 기준", "조회 기간 기준이 아니라 마지막으로 읽은 날(하루 1회) 기준. 기한 지남도 읽은 날 기준"],
    ["담당자 칸 없는 시트", sheetsLine(work)],
  ];
  return <Words title="사람별 업무" words={words} />;
}

const MAPPING_HEADS = ["분류", "이유", "Jira 판정", "Smartsheet 판정", "지금 계정 수"];

const MAPPING: [string, string, string, string, string][] = [
  [
    "생성",
    "새 계정",
    "계정 목록에 처음 나타남(예전 목록 어디에도 없던 키). 감사 로그 「User created」 가 있으면 그 시각",
    "사용자 목록에 처음 나타남(예전 목록에 없던 이메일)",
    "+1",
  ],
  ["수정", "비활성화", "active 참 → 거짓", "status ACTIVE 또는 PENDING → DEACTIVATED", "−1"],
  ["", "다시 활성", "active 거짓 → 참, 예전 목록에 있던 키", "status DEACTIVATED → ACTIVE, 예전 목록에 있던 이메일", "+1"],
  ["", "배정 해제", "assignable 참 → 거짓", "해당 없음", "−1"],
  ["", "초대 거절", "해당 없음", "status → DECLINED", "−1"],
  ["", "계정 종류 변경", "해당 없음", "seatType 바뀜. 유료와 무료 사이면 ±1, 아니면 0", "±1 또는 0"],
  [
    "",
    "권한 변경",
    "감사 로그 「Project roles changed」, 「User added to group」, 그룹에서 빠짐",
    "권한 칸 4개(admin, licensedSheetCreator, groupAdmin, resourceViewer) 바뀜, 그룹 구성원 바뀜",
    "0",
  ],
  ["삭제", "실제 삭제", "Jira 에서 사용자가 사라짐", "사용자 목록에서 사라짐", "−1"],
];

function Mapping() {
  return (
    <section aria-labelledby="criteria-mapping" className="flex flex-col gap-2">
      <h3 id="criteria-mapping" className="text-xs font-semibold text-ink-3">
        계정 변동 매핑
      </h3>
      <TableRoot>
        <Table aria-labelledby="criteria-mapping">
          <TableHead>
            <TableRow>
              {MAPPING_HEADS.map((head) => (
                <TableHeaderCell key={head}>{head}</TableHeaderCell>
              ))}
            </TableRow>
          </TableHead>
          <TableBody>
            {MAPPING.map((row) => (
              <TableRow key={row[1]}>
                {row.map((cell, index) => (
                  <TableCell key={index} className={index === 0 ? "font-semibold" : "whitespace-normal text-ink-2"}>
                    {cell}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableRoot>
      <p className="text-xs text-ink-3">
        Jira 감사 로그 항목은 시각과 바꾼 사람까지, 나머지는 날짜 단위. 이름이나 이메일만 바뀐 것은 세지 않습니다.
      </p>
    </section>
  );
}

function Shortcuts() {
  return (
    <section aria-labelledby="criteria-shortcuts" className="flex flex-col gap-2">
      <h3 id="criteria-shortcuts" className="text-xs font-semibold text-ink-3">
        단축키 (TV 화면)
      </h3>
      <TableRoot>
        <Table aria-labelledby="criteria-shortcuts">
          <TableHead>
            <TableRow>
              <TableHeaderCell>키</TableHeaderCell>
              <TableHeaderCell>동작</TableHeaderCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {SHORTCUTS.map(([key, action]) => (
              <TableRow key={key}>
                <TableCell className="w-40 font-semibold">{key}</TableCell>
                <TableCell className="text-ink-2">{action}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableRoot>
    </section>
  );
}

function Words({ title, words }: { title: string; words: [string, string][] }) {
  return (
    <section aria-label={title}>
      <h3 className="text-xs font-semibold text-ink-3">{title}</h3>
      <dl className="divide-y divide-line">
        {words.map(([term, line]) => (
          <div key={term} className="grid gap-1 py-2.5 sm:grid-cols-[10rem_1fr] sm:gap-4">
            <dt className="font-semibold">{term}</dt>
            <dd className="text-sm text-ink-2">{line}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export function CriteriaPage() {
  const peopleWork = useShowsPeopleWork();
  return (
    <section className="flex min-w-0 flex-col gap-4">
      <h2 className="text-xl font-semibold">판단 기준</h2>
      <Card className="flex flex-col gap-4">
        <Shortcuts />
        <Words title="계정과 이용자" words={WORDS} />
        <Words title="Jira 주의 티켓" words={JIRA_RISK_WORDS} />
        <Words title="프로젝트" words={PROJECT_WORDS} />
        {peopleWork ? <PeopleWorkWords /> : null}
        <Mapping />
      </Card>
      <Card>
        <Criteria />
      </Card>
    </section>
  );
}
