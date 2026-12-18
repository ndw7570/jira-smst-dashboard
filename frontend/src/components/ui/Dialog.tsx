import { useEffect, useRef, type HTMLAttributes, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { cx, focusRing } from "../../lib/cx";

interface DialogProps {
  title: string;
  onEscape?: () => void;
  children: ReactNode;
}

const focusableSelector = "button:not(:disabled), [href], input, select, textarea, [tabindex]:not([tabindex='-1'])";

function Dialog({ title, onEscape, children }: DialogProps) {
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const hidden = [...document.body.children].filter((node) => !node.contains(dialogRef.current));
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
  }, [onEscape]);

  return createPortal(
    <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-black/60 p-4">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={cx(
          "flex w-full max-w-md flex-col gap-3 rounded-lg border p-6 shadow-lg",
          "border-gray-200 dark:border-gray-800",
          "bg-white text-gray-900 dark:bg-gray-900 dark:text-gray-50",
          focusRing,
        )}
      >
        <h3 className="text-lg font-semibold text-gray-900 dark:text-gray-50">{title}</h3>
        {children}
      </div>
    </div>,
    document.body,
  );
}

function DialogFooter({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cx("flex flex-col-reverse gap-2 sm:flex-row sm:justify-end", className)} {...props} />;
}

export { Dialog, DialogFooter, type DialogProps };
