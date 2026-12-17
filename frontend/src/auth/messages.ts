import { ApiError } from "../api/envelope";

const throttled = "로그인 시도가 많습니다. 1분 뒤 다시 시도하세요";

function readable(error: unknown) {
  return error instanceof ApiError ? error.message : "알 수 없는 오류가 났습니다. 잠시 뒤 다시 시도하세요";
}

export function loginErrorMessage(error: unknown) {
  if (!(error instanceof ApiError)) return readable(error);
  if (error.status === 429) return throttled;
  if (error.code === "TEMP_PASSWORD_EXPIRED") return "임시 비밀번호가 만료되었습니다. 관리자에게 재발급을 요청해 주세요";
  if (error.status === 401) return "아이디 또는 비밀번호가 맞지 않습니다";
  return error.message;
}

const googleMessages: Record<string, string> = {
  GOOGLE_TOKEN_INVALID: "로그인을 확인하지 못했습니다. 다시 시도하세요",
  DOMAIN_NOT_ALLOWED: "회사 계정으로만 로그인할 수 있습니다",
  ACCOUNT_LOCKED: "잠긴 계정입니다. 관리자에게 문의하세요",
};

export function googleErrorMessage(error: unknown) {
  if (!(error instanceof ApiError)) return readable(error);
  if (error.status === 429) return throttled;
  return googleMessages[error.code] ?? error.message;
}

export function apiErrorLines(error: unknown) {
  if (error instanceof ApiError && error.errors.length > 0) return error.errors.map((row) => row.message);
  return [readable(error)];
}
