import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import type { DetailBlock, Row } from "../view/people";
import styles from "./PersonDetail.module.css";

function Block({ block }: { block: DetailBlock }) {
  if (block.empty !== null) return <div className={styles.none}>{block.empty}</div>;
  return (
    <ul className={styles.list}>
      {block.items.map((item) => (
        <li key={item.name}>
          <span title={item.name}>{item.name}</span>
          <span className={styles.count}>{item.text}</span>
        </li>
      ))}
    </ul>
  );
}

export function PersonDetail({ row }: { row: Row }) {
  return (
    <div className={styles.grid}>
      <div>
        <div className={styles.jira}>
          Jira 참여 스페이스<span>최근 30일 담당 · 등록 · 직접 수정 작업</span>
        </div>
        <Block block={row.detail.j} />
      </div>
      <div>
        <div className={styles.smartsheet}>
          Smartsheet 참여 시트<span>최근 30일 수정된 행을 마지막으로 고쳤거나 처음 만든 시트</span>
        </div>
        <Block block={row.detail.s} />
      </div>
    </div>
  );
}

const focusableSelector = "button, [href], input, select, textarea, [tabindex]:not([tabindex='-1'])";

export function DetailSheet({ row, onClose }: { row: Row; onClose: () => void }) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const hidden = [...document.body.children].filter((node) => !node.contains(dialogRef.current));
    hidden.forEach((node) => node.setAttribute("inert", ""));
    closeRef.current?.focus();
    return () => {
      hidden.forEach((node) => node.removeAttribute("inert"));
      opener?.focus();
    };
  }, []);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key !== "Tab") return;
      const items = [...(dialogRef.current?.querySelectorAll<HTMLElement>(focusableSelector) ?? [])];
      const first = items[0];
      const last = items[items.length - 1];
      if (!first || !last) return;
      const active = document.activeElement;
      const inside = active !== null && dialogRef.current?.contains(active) === true;
      if (!inside || (event.shiftKey && active === first)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  return createPortal(
    <div className={styles.backdrop} onClick={onClose}>
      <div
        ref={dialogRef}
        className={styles.sheet}
        role="dialog"
        aria-modal="true"
        aria-label={`${row.name} 참여 현황`}
        onClick={(event) => event.stopPropagation()}
      >
        <div className={styles.sheetHead}>
          <b>{row.name}</b>
          <button ref={closeRef} type="button" onClick={onClose}>
            닫기
          </button>
        </div>
        <PersonDetail row={row} />
      </div>
    </div>,
    document.body,
  );
}
