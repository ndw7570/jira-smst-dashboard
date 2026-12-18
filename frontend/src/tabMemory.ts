import { createContext, useContext } from "react";

const PERIOD_KEYS = ["from", "to"];

export type TabMemory = Record<string, string>;

export const TabMemoryContext = createContext<TabMemory | null>(null);

export function ownSearch(params: URLSearchParams): string {
  const own = new URLSearchParams(params);
  PERIOD_KEYS.forEach((key) => own.delete(key));
  return own.toString();
}

export function tabSearch(periodSearch: string, own: string | undefined): string {
  const merged = new URLSearchParams(periodSearch);
  new URLSearchParams(own ?? "").forEach((value, key) => merged.set(key, value));
  const text = merged.toString();
  return text ? `?${text}` : "";
}

export function useTabParams(path: string): URLSearchParams {
  const memory = useContext(TabMemoryContext);
  if (memory === null) throw new Error("useTabParams needs the app shell above it");
  return new URLSearchParams(memory[path] ?? "");
}
