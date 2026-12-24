import { useQuery } from "@tanstack/react-query";
import type { Covered } from "../format";
import type { EventSource, ReclaimReason, ToolState } from "./dashboard";
import { tv } from "../styles/tokens";
import { ApiError, networkFailureMessage, unwrap } from "./envelope";

export type TvToolKey = "jira" | "smartsheet";
export type TvKind = "added" | "changed" | "removed";

export interface TvHeadline {
  accounts: number;
  used: number;
  unused: number;
  items: number;
  per_person: number;
  used_rate: number | null;
}

export interface TvMonth {
  month: string;
  value: number | null;
}

export interface TvTool extends TvHeadline {
  accounts_note: string | null;
  prev: TvHeadline;
  daily: { day: string; value: number }[];
  top: { id: string; name: string; value: number }[];
  seat_months: TvMonth[];
  unused_months: TvMonth[];
  reclaimed_months: { month: string; value: number }[];
  reclaim: {
    target: number | null;
    reclaimed: number | null;
    new: number | null;
    remaining: number;
    note: string | null;
    rate: number | null;
  };
  units: TvUnits;
}

export interface TvUnits {
  total: number;
  active: number;
}

export interface TvSinceSlot {
  from: string;
  since: string;
}

export type TvSinceKey = "months" | "events" | "reclaim" | "review";

export type KindCounts = Record<TvKind, number>;

export type ChangeReason = Exclude<ReclaimReason, "deleted">;

export type ReasonCounts = Record<ChangeReason, number>;

export interface TvEventRow {
  day: string;
  prev_day: string;
  tool: TvToolKey;
  kind: TvKind;
  name: string;
  reason: ReclaimReason | null;
  detail: string | null;
  source: EventSource;
  changed_at: string | null;
  actor: string | null;
}

export interface TvCell {
  used: boolean;
  last: string | null;
  count: number;
  units: [string, number][];
}

export interface TvSeats {
  seats: number;
  unused: number;
  freed: number | null;
  reused: number | null;
  freed_total: number;
}

export interface TvToolSeats extends TvSeats {
  bought: number | null;
  remaining: number | null;
}

export interface TvMoney {
  seat_cost: number | null;
  leaking: number | null;
  saved: number | null;
  not_bought: number | null;
  saved_total: number | null;
  annual: number | null;
  waterfall_end: number | null;
  months: TvMonth[];
}

export interface TvIdlePerson {
  name: string;
  tools: TvToolKey[];
  last: string | null;
  days: number | null;
}

export interface TvPeople {
  total: number | null;
  active_within: Record<"7" | "30" | "60" | "90", number | null>;
  over_90: number | null;
  none: number | null;
  prev_unused: number | null;
  longest_idle: TvIdlePerson[];
}

export interface TvPeopleWorkUnit {
  tool: TvToolKey;
  name: string;
  todo: number | null;
  doing: number | null;
  done: number | null;
  rate: number | null;
  activity: number;
}

export interface TvPeopleWorkPerson {
  name: string;
  activity: number;
  activity_jira: number;
  activity_smartsheet: number;
  active_days: number;
  unit_count: number;
  task_total: number | null;
  rate: number | null;
  overdue: number | null;
  units: TvPeopleWorkUnit[];
  units_more: number;
}

export interface TvActivePerson {
  name: string;
  activity: number;
}

export interface TvPeopleWork {
  days: number;
  people: TvPeopleWorkPerson[];
  least_people: TvPeopleWorkPerson[];
  top_active?: TvActivePerson[];
  least_active?: TvActivePerson[];
}

export interface Tv {
  today: string;
  period: { from: string; to: string; days: number };
  prev: { from: string; to: string; covered: Covered };
  tools: Record<TvToolKey, TvTool | null>;
  total: (TvHeadline & { prev: TvHeadline }) | null;
  events: {
    totals: KindCounts;
    changed_by_reason: ReasonCounts;
    by_tool: Record<TvToolKey, KindCounts>;
    prev: KindCounts & { changed_by_reason: ReasonCounts };
    daily: ({ day: string } & KindCounts)[];
    recent: TvEventRow[];
  };
  persons: {
    used: number;
    unused: number;
    review: number;
    used_rate: number | null;
    idle_bins: Record<"1-30" | "31-60" | "61-90" | "90+" | "none", number>;
    rows: { name: string; j: TvCell | null; s: TvCell | null }[];
  };
  people?: TvPeople | null;
  people_work?: TvPeopleWork | null;
  reclaim_total: {
    target: number | null;
    reclaimed: number | null;
    new: number | null;
    remaining: number | null;
    rate: number | null;
  };
  reclaimed_list: { day: string | null; tool: TvToolKey; name: string; kind: TvKind | null; reason: ReclaimReason | null }[];
  seats: Record<TvToolKey, TvToolSeats | null> & { total: TvSeats | null };
  money: TvMoney | null;
  J: ToolState;
  S: ToolState;
  since: Record<TvSinceKey, TvSinceSlot | null>;
  login: TvLogin;
}

export interface TvLogin {
  last: { at: number; name: string | null; role: string } | null;
  fail_today: number;
  ok_today: number;
}

export const TV_REFRESH_MS = tv.refreshMs;

export interface TvRange {
  from: string | null;
  to: string | null;
}

export function rangeSearch(range: TvRange): string {
  const search = new URLSearchParams();
  if (range.from !== null) search.set("from", range.from);
  if (range.to !== null) search.set("to", range.to);
  const text = search.toString();
  return text ? `?${text}` : "";
}

export async function fetchTv(range: TvRange): Promise<Tv> {
  let response: Response;
  try {
    response = await fetch(new URL(`/api/usage/tv/${rangeSearch(range)}`, window.location.origin), {
      headers: { Accept: "application/json" },
    });
  } catch {
    throw new ApiError(0, "NETWORK_ERROR", networkFailureMessage);
  }
  return unwrap<Tv>(response);
}

export function useTv(range: TvRange) {
  return useQuery({
    queryKey: ["tv", range.from, range.to],
    queryFn: () => fetchTv(range),
    retry: false,
    refetchInterval: TV_REFRESH_MS,
    refetchIntervalInBackground: true,
    refetchOnWindowFocus: false,
  });
}
