import { useState, type FormEvent } from "react";
import { ApiError } from "../api/envelope";
import { FAIL_REASON_TEXT, useLoginPages, type LoginFilter, type LoginResult, type LoginRow } from "../api/logins";
import { Button } from "../components/ui/Button";
import { SegmentedControl, SegmentedItem } from "../components/ui/SegmentedControl";
import { Table, TableBody, TableCell, TableHead, TableHeaderCell, TableRoot, TableRow } from "../components/ui/Table";
import { cx } from "../lib/cx";
import { LoadError, PanelBody, PanelHead } from "../unit/panelParts";
import type { ContentProps } from "../unit/SidePanel";
import type { LoginTarget } from "../unit/unitPanelContext";
import { MethodMark, TempMark, roleText, stampOrDash } from "./parts";

const RESULTS: [LoginResult | null, string][] = [
  [null, "전부"],
  ["ok", "성공"],
  ["fail", "실패"],
];

const HEADS = ["일시", "ID", "결과", "IP", "권한", "방식", "기기"];

const FIELD = "rounded-md border border-line-strong bg-surface px-2 py-1 text-sm";

function resultText(row: LoginRow): string {
  if (row.result === "ok") return "성공";
  return row.fail_reason === null ? "실패" : `실패, ${FAIL_REASON_TEXT[row.fail_reason]}`;
}

function idText(row: LoginRow): string {
  const id = row.known ? row.login_id : `없는 ID ${row.login_id}`;
  return row.name === null ? id : `${id} (${row.name})`;
}

function Row({ row }: { row: LoginRow }) {
  return (
    <TableRow>
      <TableCell className="num">{stampOrDash(row.at)}</TableCell>
      <TableCell>{idText(row)}</TableCell>
      <TableCell className={cx(row.result === "fail" && "text-bad-ink")}>{resultText(row)}</TableCell>
      <TableCell className="num">{row.ip ?? "-"}</TableCell>
      <TableCell>{roleText(row.role)}</TableCell>
      <TableCell>
        <MethodMark method={row.method} />
      </TableCell>
      <TableCell title={row.user_agent ?? undefined}>
        {row.device ?? "-"}
        {row.temp_password ? <TempMark /> : null}
      </TableCell>
    </TableRow>
  );
}

function reasonOf(error: unknown) {
  return error instanceof ApiError ? error.message : "불러오지 못했습니다";
}

export function LoginContent({ target, titleId }: ContentProps<LoginTarget>) {
  const [filter, setFilter] = useState<LoginFilter>({ result: target.result, loginId: target.loginId, from: "", to: "" });
  const [draft, setDraft] = useState({ loginId: target.loginId, from: "", to: "" });
  const pages = useLoginPages(filter);
  const rows = pages.data?.pages.flatMap((page) => page.rows) ?? [];
  const keepDays = pages.data?.pages[0]?.keep_days;

  function submit(event: FormEvent) {
    event.preventDefault();
    setFilter((now) => ({ ...now, ...draft }));
  }

  return (
    <>
      <PanelHead titleId={titleId} title="로그인 기록" subtitle={keepDays === undefined ? "" : `보관 ${keepDays}일`} back={null} />
      <PanelBody>
        <div className="flex flex-col gap-3">
          <SegmentedControl role="group" aria-label="결과">
            {RESULTS.map(([key, label]) => (
              <SegmentedItem key={label} pressed={filter.result === key} onClick={() => setFilter((now) => ({ ...now, result: key }))}>
                {label}
              </SegmentedItem>
            ))}
          </SegmentedControl>
          <form role="search" aria-label="로그인 기록 거르기" onSubmit={submit} className="flex flex-wrap items-end gap-2 text-sm">
            <label className="flex flex-col gap-1">
              <span className="text-xs text-ink-3">ID</span>
              <input
                type="search"
                value={draft.loginId}
                onChange={(event) => setDraft((now) => ({ ...now, loginId: event.target.value }))}
                className={cx(FIELD, "w-40")}
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-xs text-ink-3">시작일</span>
              <input
                type="date"
                value={draft.from}
                onChange={(event) => setDraft((now) => ({ ...now, from: event.target.value }))}
                className={FIELD}
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-xs text-ink-3">종료일</span>
              <input
                type="date"
                value={draft.to}
                onChange={(event) => setDraft((now) => ({ ...now, to: event.target.value }))}
                className={FIELD}
              />
            </label>
            <Button type="submit" variant="secondary">
              거르기
            </Button>
          </form>
          {pages.isError ? (
            <LoadError text={reasonOf(pages.error)} onRetry={() => void pages.refetch()} />
          ) : pages.data === undefined ? (
            <p className="text-sm text-ink-3">불러오는 중</p>
          ) : rows.length === 0 ? (
            <p className="text-sm text-ink-3">기록 없음</p>
          ) : (
            <TableRoot>
              <Table aria-label="로그인 기록 목록">
                <TableHead>
                  <TableRow>
                    {HEADS.map((head) => (
                      <TableHeaderCell key={head}>{head}</TableHeaderCell>
                    ))}
                  </TableRow>
                </TableHead>
                <TableBody>
                  {rows.map((row, index) => (
                    <Row key={index} row={row} />
                  ))}
                </TableBody>
              </Table>
            </TableRoot>
          )}
          {pages.hasNextPage ? (
            <Button variant="secondary" disabled={pages.isFetchingNextPage} onClick={() => void pages.fetchNextPage()}>
              더 보기
            </Button>
          ) : null}
        </div>
      </PanelBody>
    </>
  );
}
