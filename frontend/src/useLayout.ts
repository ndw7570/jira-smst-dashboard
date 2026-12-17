import { useSyncExternalStore } from "react";

export type Layout = "desktop" | "icons" | "mobile";

const desktopQuery = "(min-width: 1024px)";
const iconsQuery = "(min-width: 768px)";

function subscribe(onChange: () => void) {
  const lists = [window.matchMedia(desktopQuery), window.matchMedia(iconsQuery)];
  lists.forEach((list) => list.addEventListener("change", onChange));
  return () => lists.forEach((list) => list.removeEventListener("change", onChange));
}

function snapshot(): Layout {
  if (window.matchMedia(desktopQuery).matches) return "desktop";
  if (window.matchMedia(iconsQuery).matches) return "icons";
  return "mobile";
}

export function useLayout(): Layout {
  return useSyncExternalStore(subscribe, snapshot);
}
