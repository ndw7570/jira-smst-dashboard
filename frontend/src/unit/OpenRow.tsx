import type { KeyboardEvent, ReactNode } from "react";
import { TableCell, TableRow } from "../components/ui/Table";
import { cx, focusRing } from "../lib/cx";

interface OpenRowProps {
  onOpen: (row: HTMLTableRowElement) => void;
  children: ReactNode;
}

export function OpenRow({ onOpen, children }: OpenRowProps) {
  function onKeyDown(event: KeyboardEvent<HTMLTableRowElement>) {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    onOpen(event.currentTarget);
  }
  return (
    <TableRow
      tabIndex={0}
      aria-haspopup="dialog"
      className={cx("cursor-pointer hover:bg-gray-50 dark:hover:bg-gray-800/60", focusRing, "-outline-offset-2")}
      onClick={(event) => onOpen(event.currentTarget)}
      onKeyDown={onKeyDown}
    >
      {children}
      <TableCell aria-hidden="true" className="w-6 text-right text-gray-400">
        ›
      </TableCell>
    </TableRow>
  );
}
