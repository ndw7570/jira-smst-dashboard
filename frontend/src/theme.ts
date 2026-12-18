import { createContext, useContext, useSyncExternalStore } from "react";

export type Theme = "light" | "dark";

const storageKey = "ix-theme";
const darkQuery = "(prefers-color-scheme: dark)";
const listeners = new Set<() => void>();

function isTheme(value: string | null): value is Theme {
  return value === "light" || value === "dark";
}

export function currentTheme(): Theme {
  const stored = localStorage.getItem(storageKey);
  if (isTheme(stored)) return stored;
  return window.matchMedia(darkQuery).matches ? "dark" : "light";
}

export function applyTheme(theme: Theme) {
  document.documentElement.setAttribute("data-theme", theme);
  listeners.forEach((listener) => listener());
}

export function chooseTheme(theme: Theme) {
  localStorage.setItem(storageKey, theme);
  applyTheme(theme);
}

function followSystem() {
  if (!isTheme(localStorage.getItem(storageKey))) applyTheme(currentTheme());
}

function subscribe(onChange: () => void) {
  listeners.add(onChange);
  const system = window.matchMedia(darkQuery);
  system.addEventListener("change", followSystem);
  return () => {
    listeners.delete(onChange);
    system.removeEventListener("change", followSystem);
  };
}

export const ForcedTheme = createContext<Theme | null>(null);

export function useTheme(): Theme {
  const forced = useContext(ForcedTheme);
  const current = useSyncExternalStore(subscribe, currentTheme);
  return forced ?? current;
}
