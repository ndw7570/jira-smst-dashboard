import { useSyncExternalStore } from "react";

const wideQuery = "(min-width: 640px)";

function subscribe(onChange: () => void) {
  const list = window.matchMedia(wideQuery);
  list.addEventListener("change", onChange);
  return () => list.removeEventListener("change", onChange);
}

export function useIsMobile(): boolean {
  return useSyncExternalStore(subscribe, () => !window.matchMedia(wideQuery).matches);
}

export function prefersReducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}
