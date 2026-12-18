import { useEffect, type RefObject } from "react";

const focusableSelector = "button:not(:disabled), [href], input, select, textarea, [tabindex]:not([tabindex='-1'])";

interface ModalFocusOptions {
  active?: boolean;
  onEscape?: () => void;
  initial?: RefObject<HTMLElement | null>;
  restoreTo?: HTMLElement | null;
}

export function useModalFocus(
  containerRef: RefObject<HTMLElement | null>,
  { active = true, onEscape, initial, restoreTo }: ModalFocusOptions = {},
) {
  useEffect(() => {
    if (!active) return;
    const opener = restoreTo ?? (document.activeElement as HTMLElement | null);
    const container = containerRef.current;
    const hidden = [...document.body.children].filter((node) => !node.contains(container));
    hidden.forEach((node) => node.setAttribute("inert", ""));
    (initial?.current ?? container?.querySelector<HTMLElement>(focusableSelector))?.focus();
    return () => {
      hidden.forEach((node) => node.removeAttribute("inert"));
      if (opener?.isConnected) opener.focus();
    };
  }, [active, containerRef, initial, restoreTo]);

  useEffect(() => {
    if (!active) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        onEscape?.();
        return;
      }
      if (event.key !== "Tab") return;
      const container = containerRef.current;
      const items = [...(container?.querySelectorAll<HTMLElement>(focusableSelector) ?? [])];
      const first = items[0];
      const last = items[items.length - 1];
      if (!first || !last) return;
      const focused = document.activeElement;
      const inside = focused !== null && container?.contains(focused) === true;
      if (!inside || (event.shiftKey && focused === first)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      } else if (!event.shiftKey && focused === last) {
        event.preventDefault();
        first.focus();
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [active, containerRef, onEscape]);
}
