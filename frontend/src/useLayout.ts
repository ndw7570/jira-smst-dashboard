import { useSyncExternalStore } from "react";

const wideQuery = "(min-width: 640px)";
const desktopQuery = "(min-width: 1024px)";

function subscriberFor(query: string) {
  return (onChange: () => void) => {
    const list = window.matchMedia(query);
    list.addEventListener("change", onChange);
    return () => list.removeEventListener("change", onChange);
  };
}

const subscribeWide = subscriberFor(wideQuery);
const subscribeDesktop = subscriberFor(desktopQuery);

export function useIsMobile(): boolean {
  return useSyncExternalStore(subscribeWide, () => !window.matchMedia(wideQuery).matches);
}

export function useIsDesktop(): boolean {
  return useSyncExternalStore(subscribeDesktop, () => window.matchMedia(desktopQuery).matches);
}

export function prefersReducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}
