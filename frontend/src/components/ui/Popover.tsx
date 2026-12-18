import { useEffect, useRef, type ReactNode, type RefObject } from "react";
import { cx } from "../../lib/cx";

interface PopoverProps {
  label: string;
  anchor: RefObject<HTMLElement | null>;
  onClose: () => void;
  className?: string;
  children: ReactNode;
}

const focusableSelector = "input, button:not(:disabled), [href], select, textarea, [tabindex]:not([tabindex='-1'])";

function Popover({ label, anchor, onClose, className, children }: PopoverProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);

  useEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    panelRef.current?.querySelector<HTMLElement>(focusableSelector)?.focus();
    const trigger = anchor.current;
    function close() {
      closeRef.current();
      trigger?.focus();
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      close();
    }
    function onPointerDown(event: MouseEvent) {
      const target = event.target as Node;
      if (panelRef.current?.contains(target) || trigger?.contains(target)) return;
      closeRef.current();
    }
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("mousedown", onPointerDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("mousedown", onPointerDown);
    };
  }, [anchor]);

  return (
    <div
      ref={panelRef}
      role="dialog"
      aria-label={label}
      className={cx(
        "absolute right-0 top-full z-40 mt-2 min-w-60 rounded-md border p-2.5 text-sm shadow-md",
        "border-gray-200 dark:border-gray-800",
        "text-gray-900 dark:text-gray-50",
        "bg-white dark:bg-gray-950",
        className,
      )}
    >
      {children}
    </div>
  );
}

export { Popover, type PopoverProps };
