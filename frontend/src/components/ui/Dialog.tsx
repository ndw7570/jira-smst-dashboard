import { useRef, type HTMLAttributes, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { cx, focusRing } from "../../lib/cx";
import { useModalFocus } from "./useModalFocus";

interface DialogProps {
  title: string;
  onEscape?: () => void;
  children: ReactNode;
}

function Dialog({ title, onEscape, children }: DialogProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  useModalFocus(dialogRef, { onEscape });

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
