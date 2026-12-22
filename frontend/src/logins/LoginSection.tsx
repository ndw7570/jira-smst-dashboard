import type { ReactNode } from "react";
import { useLoginSummary, type LoginFailId, type LoginOk, type LoginResult } from "../api/logins";
import { useIsAdmin } from "../auth/useMe";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { Table, TableBody, TableCell, TableHead, TableHeaderCell, TableRoot, TableRow } from "../components/ui/Table";
import { fmtNum } from "../format";
import { cx } from "../lib/cx";
import { OpenRow } from "../unit/OpenRow";
import { useOpenPanel } from "../unit/unitPanelContext";
import { MethodMark, STREAK_ALERT, TempMark, roleText, stampOrDash } from "./parts";

const OK_HEADS = ["일시", "ID", "이름", "IP", "권한", "방식", "기기"];
const FAIL_HEADS = ["ID", "연속 실패", "마지막 실패", "마지막 성공"];

function Heads({ heads }: { heads: string[] }) {
  return (
    <TableHead>
      <TableRow>
        {heads.map((head) => (
          <TableHeaderCell key={head}>{head}</TableHeaderCell>
        ))}
        <TableHeaderCell aria-hidden="true" className="w-6" />
      </TableRow>
    </TableHead>
  );
}

function LoginCard({
  title,
  heads,
  empty,
  rows,
  onAll,
  children,
}: {
  title: string;
  heads: string[];
  empty: string;
  rows: number;
  onAll: (opener: HTMLElement) => void;
  children: ReactNode;
}) {
  return (
    <Card className="flex min-w-0 flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <h4 className="text-sm font-semibold">{title}</h4>
        <Button variant="secondary" aria-haspopup="dialog" onClick={(event) => onAll(event.currentTarget)}>
          전체 보기
        </Button>
      </div>
      {rows === 0 ? (
        <p className="text-sm text-ink-3">{empty}</p>
      ) : (
        <TableRoot>
          <Table aria-label={title}>
            <Heads heads={heads} />
            <TableBody>{children}</TableBody>
          </Table>
        </TableRoot>
      )}
    </Card>
  );
}

function OkRow({ row, onOpen }: { row: LoginOk; onOpen: (opener: HTMLElement) => void }) {
  return (
    <OpenRow onOpen={onOpen}>
      <TableCell className="num">{stampOrDash(row.at)}</TableCell>
      <TableCell>{row.login_id}</TableCell>
      <TableCell>{row.name ?? "-"}</TableCell>
      <TableCell className="num">{row.ip ?? "-"}</TableCell>
      <TableCell>{roleText(row.role)}</TableCell>
      <TableCell>
        <MethodMark method={row.method} />
      </TableCell>
      <TableCell>
        {row.device ?? "-"}
        {row.temp_password ? <TempMark /> : null}
      </TableCell>
    </OpenRow>
  );
}

function FailRow({ row, onOpen }: { row: LoginFailId; onOpen: (opener: HTMLElement) => void }) {
  return (
    <OpenRow onOpen={onOpen}>
      <TableCell>{row.known ? row.login_id : `없는 ID ${row.login_id}`}</TableCell>
      <TableCell className={cx("num text-right", row.streak >= STREAK_ALERT && "font-semibold text-bad-ink")}>
        {fmtNum(row.streak)}
      </TableCell>
      <TableCell className="num">{stampOrDash(row.last_fail)}</TableCell>
      <TableCell className="num">{stampOrDash(row.last_ok)}</TableCell>
    </OpenRow>
  );
}

export function LoginSection() {
  const admin = useIsAdmin();
  const summary = useLoginSummary(admin);
  const openPanel = useOpenPanel();
  if (!admin) return null;
  const data = summary.data;
  const open = (result: LoginResult | null, loginId: string) => (opener: HTMLElement) =>
    openPanel({ kind: "login", result, loginId }, opener);
  return (
    <section aria-label="로그인 기록" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <h3 className="text-base font-semibold">로그인 기록</h3>
        {data ? (
          <p className="text-sm text-ink-2">
            오늘 성공 <span className="num">{fmtNum(data.today.ok)}</span>, 실패{" "}
            <span className="num">{fmtNum(data.today.fail)}</span>
          </p>
        ) : null}
      </div>
      {data === undefined ? (
        <p className="text-sm text-ink-3">{summary.isError ? "로그인 기록을 불러오지 못했습니다" : "불러오는 중"}</p>
      ) : (
        <div className="grid items-start gap-4 lg:grid-cols-2">
          <LoginCard title="최근 로그인" heads={OK_HEADS} empty="기록 없음" rows={data.ok.length} onAll={open("ok", "")}>
            {data.ok.map((row, index) => (
              <OkRow key={index} row={row} onOpen={open(null, row.login_id)} />
            ))}
          </LoginCard>
          <LoginCard title="로그인 실패" heads={FAIL_HEADS} empty="기록 없음" rows={data.fail.length} onAll={open("fail", "")}>
            {data.fail.map((row, index) => (
              <FailRow key={index} row={row} onOpen={open("fail", row.known ? row.login_id : "")} />
            ))}
          </LoginCard>
        </div>
      )}
    </section>
  );
}
