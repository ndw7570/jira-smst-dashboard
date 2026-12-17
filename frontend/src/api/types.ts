export type Status = "act" | "low" | "none";

export type JiraProjectCount = { a: number; r: number; u?: number };

export type JiraPerson = {
  last: number | null;
  a7: number;
  a30: number;
  sp: string[];
  proj: [string, JiraProjectCount][];
  st: Status;
};

export type SmartsheetPerson = {
  last: number | null;
  a7: number;
  a30: number;
  sp: string[];
  mod: [string, { m: number; c: number }][];
  asg: [string, { n: number; open: number }][];
  asgOK: boolean;
  pending: boolean;
  st: Status;
  edits90: number | null;
};

export type Person = {
  name: string;
  email: string;
  j: JiraPerson | null;
  s: SmartsheetPerson | null;
};

export type JiraAccount = {
  id: string;
  name: string;
  email: string;
  type: string;
  active: boolean;
};

export type JiraIssue = {
  id: string;
  p: string;
  a: JiraAccount | null;
  r: JiraAccount | null;
  u: number | null;
  c: number | null;
  sc: string | null;
  scd: number | null;
};

export type JiraProject = {
  key: string;
  name: string;
  total: number;
  last: number | null;
};

export type JiraBlock = {
  outsiders: number;
  assignFail: number;
  partial: number;
  issues: JiraIssue[];
  projects: JiraProject[];
};

export type SheetRow = {
  sh: string;
  mb: string;
  m: number | null;
  cr: number | null;
  st: string;
  cb: string;
};

export type RiskRow = {
  t: string;
  sh: string;
  as: string;
  ro: string;
  desc: string;
  st: string;
  m: number | null;
};

export type AssignedRow = {
  sh: string;
  who: { email: string; name: string }[];
  st: string;
  m: number | null;
};

export type SmartsheetBlock = {
  rows: SheetRow[];
  risk: RiskRow[];
  riskError: string | null;
  seats: number;
  asgOK: boolean;
  asgDone: boolean;
  asgError: string | null;
  partial: number;
  asg: AssignedRow[];
};

export type R = {
  now: number;
  T7: number;
  T30: number;
  persons: Person[];
  J: JiraBlock | null;
  S: SmartsheetBlock | null;
};

export type Tool = "jira" | "smartsheet";
