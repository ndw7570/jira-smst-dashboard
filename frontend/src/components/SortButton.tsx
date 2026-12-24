import type { ReactNode } from "react";

export type SortArrow = "asc" | "desc" | null;

export function ariaSortOf(direction: SortArrow) {
  if (direction === null) return "none";
  return direction === "asc" ? "ascending" : "descending";
}

function arrowOf(direction: SortArrow) {
  if (direction === null) return "";
  return direction === "asc" ? " ▲" : " ▼";
}

export function SortButton({
  direction,
  onClick,
  label,
  children,
}: {
  direction: SortArrow;
  onClick: () => void;
  label?: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className="font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
    >
      {children}
      <span aria-hidden="true">{arrowOf(direction)}</span>
    </button>
  );
}
