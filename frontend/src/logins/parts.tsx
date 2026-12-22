import { METHOD_TEXT, type LoginMethod } from "../api/logins";
import { tierLabels, type Tier } from "../api/accounts";
import { shortStamp } from "../lib/format";

const METHOD_MARK: Record<LoginMethod, string> = { password: "ID", google: "G" };

export function stampOrDash(ms: number | null): string {
  return ms === null ? "-" : shortStamp(ms);
}

export function roleText(role: string | null): string {
  if (role === null) return "-";
  return tierLabels[role as Tier] ?? role;
}

export function MethodMark({ method }: { method: LoginMethod }) {
  return (
    <span
      role="img"
      aria-label={METHOD_TEXT[method]}
      title={METHOD_TEXT[method]}
      className="inline-flex h-5 min-w-5 items-center justify-center rounded border border-line-strong px-1 text-[10px] font-semibold text-ink-2"
    >
      {METHOD_MARK[method]}
    </span>
  );
}

export function TempMark() {
  return (
    <span role="img" aria-label="임시 비밀번호" title="임시 비밀번호" className="ml-1 inline-block h-2 w-2 rounded-full bg-warn" />
  );
}

export const STREAK_ALERT = 3;
