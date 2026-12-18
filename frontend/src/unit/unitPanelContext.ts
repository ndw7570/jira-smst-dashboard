import { createContext, useContext } from "react";

export interface UnitTarget {
  id: string;
  name: string;
}

export type OpenUnit = (target: UnitTarget, opener: HTMLElement) => void;

export const UnitPanelContext = createContext<OpenUnit | null>(null);

export function useOpenUnit(): OpenUnit {
  const open = useContext(UnitPanelContext);
  if (open === null) throw new Error("useOpenUnit needs a UnitPanelProvider above it");
  return open;
}
