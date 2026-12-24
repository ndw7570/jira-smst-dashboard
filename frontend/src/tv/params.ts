import type { TvRange } from "../api/tv";

export const BOARD_COUNT = 6;
export const BOARD_MAX = 7;
export const PEOPLE_BOARD = 4;
export const DEFAULT_INTERVAL_S = 30;

export interface TvParams {
  boards: number[];
  listed: boolean;
  fixed: number | null;
  intervalMs: number;
  all: boolean;
  fill: boolean;
  range: TvRange;
  warnings: string[];
}

function boardNumber(text: string): number | null {
  const value = Number(text.trim());
  return Number.isInteger(value) && value >= 1 && value <= BOARD_MAX ? value : null;
}

export function parseTvParams(search: URLSearchParams): TvParams {
  const warnings: string[] = [];
  const all = Array.from({ length: BOARD_COUNT }, (_, index) => index + 1);

  let boards = all;
  let listed = false;
  const listText = search.get("boards");
  if (listText !== null) {
    const parsed = listText.split(",").map(boardNumber);
    const valid = parsed.filter((value): value is number => value !== null);
    if (valid.length === 0 || valid.length !== parsed.length) warnings.push(`boards=${listText} 중 1~${BOARD_MAX} 이 아닌 값은 뺐습니다`);
    if (valid.length > 0) {
      boards = valid;
      listed = true;
    }
  }

  let fixed: number | null = null;
  const boardText = search.get("board");
  if (boardText !== null) {
    fixed = boardNumber(boardText);
    if (fixed === null) warnings.push(`board=${boardText} 는 1~${BOARD_MAX} 이 아니라 순환합니다`);
  }

  let intervalMs = DEFAULT_INTERVAL_S * 1000;
  const intervalText = search.get("interval");
  if (intervalText !== null) {
    const seconds = Number(intervalText);
    if (Number.isFinite(seconds) && seconds >= 5) intervalMs = seconds * 1000;
    else warnings.push(`interval=${intervalText} 는 5초 이상 숫자가 아니라 ${DEFAULT_INTERVAL_S}초로 돕니다`);
  }

  return {
    boards,
    listed,
    fixed,
    intervalMs,
    all: search.get("view") === "all",
    fill: search.get("fit") === "fill",
    range: { from: search.get("from") || null, to: search.get("to") || null },
    warnings,
  };
}
