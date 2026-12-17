export type Theme = "light" | "dark";

const storageKey = "ix-theme";

function isTheme(value: string | null): value is Theme {
  return value === "light" || value === "dark";
}

export function currentTheme(): Theme {
  const stored = localStorage.getItem(storageKey);
  if (isTheme(stored)) return stored;
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function applyTheme(theme: Theme) {
  document.documentElement.setAttribute("data-theme", theme);
}

export function chooseTheme(theme: Theme) {
  localStorage.setItem(storageKey, theme);
  applyTheme(theme);
}
