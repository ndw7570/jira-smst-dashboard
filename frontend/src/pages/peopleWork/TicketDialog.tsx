import { useState } from "react";
import { useWorkTickets, type WorkTicket } from "../../api/peopleWork";
import { ErrorBox } from "../../components/ErrorBox";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Dialog, DialogFooter } from "../../components/ui/Dialog";
import { Table, TableBody, TableCell, TableHead, TableRoot, TableRow } from "../../components/ui/Table";
import { fmtNum, mdDot } from "../../format";
import { cx, focusRing } from "../../lib/cx";
import { kstStamp } from "../../lib/format";
import { ColumnHead, DayValue, END_TIP, START_TIP, STAGE_NAME } from "./columns";
import type { TicketTarget } from "./WorkRow";

const HEADS: [string, string | undefined][] = [
  ["키", undefined],
  ["제목", undefined],
  ["상위 작업", undefined],
  ["단계", undefined],
  ["시작일", START_TIP],
  ["종료일", END_TIP],
  ["완료한 날", undefined],
  ["기한 지남", undefined],
  ["우선순위", undefined],
  ["고친 날", undefined],
];

function updatedDay(iso: string | null): string {
  if (iso === null) return "-";
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) throw new Error(`고친 날을 읽을 수 없습니다: ${iso}`);
  return mdDot(kstStamp(ms).day);
}

function parentText(ticket: WorkTicket): string {
  if (ticket.parent_key === null) return "-";
  return ticket.parent_summary === null ? ticket.parent_key : `${ticket.parent_key} ${ticket.parent_summary}`;
}

function TicketRow({ ticket }: { ticket: WorkTicket }) {
  return (
    <TableRow>
      <TableCell className="num">
        {ticket.url === null ? (
          ticket.key
        ) : (
          <a href={ticket.url} target="_blank" rel="noopener noreferrer" className={cx("text-ink underline", focusRing)}>
            {ticket.key}
          </a>
        )}
      </TableCell>
      <TableCell className="min-w-60 whitespace-normal">{ticket.summary}</TableCell>
      <TableCell className="min-w-40 whitespace-normal">{parentText(ticket)}</TableCell>
      <TableCell>{STAGE_NAME[ticket.stage]}</TableCell>
      <TableCell>
        <DayValue day={ticket.start_date} created={ticket.start_is_created} />
      </TableCell>
      <TableCell>
        <DayValue day={ticket.end_date} />
      </TableCell>
      <TableCell>
        <DayValue day={ticket.done_date} />
      </TableCell>
      <TableCell>
        {ticket.overdue ? (
          <Badge variant="error">지남</Badge>
        ) : (
          <span className="text-ink-faint">-</span>
        )}
      </TableCell>
      <TableCell>{ticket.priority ?? "-"}</TableCell>
      <TableCell className="num">{updatedDay(ticket.updated_at)}</TableCell>
    </TableRow>
  );
}

function reasonOf(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

export function TicketDialog({ target, from, to, onClose }: { target: TicketTarget; from: string; to: string; onClose: () => void }) {
  const [page, setPage] = useState(1);
  const query = useWorkTickets({ person: target.personKey, stage: target.stage, unit: target.unitId, from, to, page });
  const title = [target.personName, target.unitName, `${STAGE_NAME[target.stage]} 티켓`].filter((part) => part !== null).join(" ");
  const data = query.data;
  const pages = data === undefined ? 1 : Math.max(1, Math.ceil(data.total / data.page_size));
  const first = data === undefined ? 0 : (data.page - 1) * data.page_size + 1;
  const last = data === undefined ? 0 : first + data.tickets.length - 1;
  return (
    <Dialog title={title} onEscape={onClose} className="max-w-6xl">
      {data === undefined ? (
        query.isError ? (
          <ErrorBox reason={reasonOf(query.error)} />
        ) : (
          <p className="text-sm text-ink-3">불러오는 중</p>
        )
      ) : data.total === 0 ? (
        <p className="text-sm text-ink-3">이 단계의 티켓이 없습니다.</p>
      ) : (
        <>
          <TableRoot className="max-h-[60vh] rounded-lg border border-line">
            <Table aria-label={title} className="border-b-0">
              <TableHead>
                <TableRow>
                  {HEADS.map(([head, tip]) => (
                    <ColumnHead key={head} head={head} tip={tip} right={false} />
                  ))}
                </TableRow>
              </TableHead>
              <TableBody>
                {data.tickets.map((ticket) => (
                  <TicketRow key={ticket.key} ticket={ticket} />
                ))}
              </TableBody>
            </Table>
          </TableRoot>
          <div className="flex items-center justify-end gap-2 text-sm text-ink-3">
            <span>{data.tickets.length === 0 ? `${fmtNum(data.total)}건` : `${fmtNum(data.total)}건 중 ${first} - ${last}`}</span>
            <Button variant="ghost" aria-label="이전 쪽" disabled={page <= 1} onClick={() => setPage(page - 1)}>
              이전
            </Button>
            <span>{`${page} / ${pages}쪽`}</span>
            <Button variant="ghost" aria-label="다음 쪽" disabled={page >= pages} onClick={() => setPage(page + 1)}>
              다음
            </Button>
          </div>
        </>
      )}
      <DialogFooter>
        <Button onClick={onClose}>닫기</Button>
      </DialogFooter>
    </Dialog>
  );
}
