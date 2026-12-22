import { Criteria } from "../components/Criteria";
import { Card } from "../components/ui/Card";
import { Table, TableBody, TableCell, TableHead, TableHeaderCell, TableRoot, TableRow } from "../components/ui/Table";

const SHORTCUTS: [string, string][] = [
  ["A", "순환 ↔ 합본"],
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

function Words() {
  return (
    <section aria-label="계정과 이용자">
      <h3 className="text-xs font-semibold text-ink-3">계정과 이용자</h3>
      <dl className="divide-y divide-line">
        {WORDS.map(([term, line]) => (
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
  return (
    <section className="flex min-w-0 flex-col gap-4">
      <h2 className="text-xl font-semibold">판단 기준</h2>
      <Card className="flex flex-col gap-4">
        <Shortcuts />
        <Words />
      </Card>
      <Card>
        <Criteria />
      </Card>
    </section>
  );
}
