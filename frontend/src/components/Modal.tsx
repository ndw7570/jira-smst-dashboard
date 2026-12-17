import { useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import styles from "./Modal.module.css";

interface ModalProps {
  title: string;
  onEscape?: () => void;
  children: ReactNode;
}

const focusableSelector =
  "button:not(:disabled), [href], input, select, textarea, [tabindex]:not([tabindex='-1'])";

export function Modal({ title, onEscape, children }: ModalProps) {
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const hidden = [...document.body.children].filter(
      (node) => !node.contains(dialogRef.current),
    );
    hidden.forEach((node) => node.setAttribute("inert", ""));
    dialogRef.current?.querySelector<HTMLElement>(focusableSelector)?.focus();
    return () => {
      hidden.forEach((node) => node.removeAttribute("inert"));
      opener?.focus();
    };
  }, []);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        onEscape?.();
        return;
      }
      if (event.key !== "Tab") return;
      const items = [
        ...(dialogRef.current?.querySelectorAll<HTMLElement>(
          focusableSelector,
        ) ?? []),
      ];
      const first = items[0];
      const last = items[items.length - 1];
      if (!first || !last) return;
      const active = document.activeElement;
      const inside =
        active !== null && dialogRef.current?.contains(active) === true;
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
  }, [onEscape]);

  return createPortal(
    <div className={styles.backdrop}>
      <div
        ref={dialogRef}
        className={styles.dialog}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <h3 className={styles.title}>{title}</h3>
        {children}
      </div>
    </div>,
    document.body,
  );
}
