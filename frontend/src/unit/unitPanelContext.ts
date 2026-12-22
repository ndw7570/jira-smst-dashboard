import { createContext, useContext } from "react";
import type { JiraRisk, Risk } from "../api/dashboard";
import type { DayTool } from "../api/day";
import type { LoginResult } from "../api/logins";

export interface UnitTarget {
  id: string;
  name: string;
}

export interface DayTarget {
  kind: "day";
  tool: DayTool;
  day: string;
}

export interface UnitPanelTarget extends UnitTarget {
  kind: "unit";
  back?: DayTarget;
}

export interface RiskTarget {
  kind: "risk";
  rows: Risk[];
  index: number;
  today: string;
}

export interface JiraRiskTarget {
  kind: "jira-risk";
  rows: JiraRisk[];
  index: number;
}

export interface CollectTarget {
  kind: "collect";
}

export interface LoginTarget {
  kind: "login";
  result: LoginResult | null;
  loginId: string;
}

export type PanelTarget = UnitPanelTarget | DayTarget | RiskTarget | JiraRiskTarget | CollectTarget | LoginTarget;

export type OpenPanel = (target: PanelTarget, opener: HTMLElement) => void;

export type OpenUnit = (target: UnitTarget, opener: HTMLElement) => void;

export const UnitPanelContext = createContext<OpenPanel | null>(null);

export function useOpenPanel(): OpenPanel {
  const open = useContext(UnitPanelContext);
  if (open === null) throw new Error("useOpenPanel needs a UnitPanelProvider above it");
  return open;
}

export function useOpenUnit(): OpenUnit {
  const open = useOpenPanel();
  return (target, opener) => open({ kind: "unit", ...target }, opener);
}
