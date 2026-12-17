import { HttpResponse, http } from "msw";
import { setupServer } from "msw/node";

export interface MeBody {
  id: number;
  username: string;
  email: string;
  role: string | null;
  is_superuser: boolean;
  tier: string;
  grantable_roles: string[];
  must_change_password: boolean;
}

export const operator: MeBody = {
  id: 1,
  username: "kim",
  email: "kim@example.com",
  role: null,
  is_superuser: false,
  tier: "operator",
  grantable_roles: [],
  must_change_password: false,
};

export function ok(results: unknown) {
  return HttpResponse.json({ success: true, code: "OK", code_no: 20000, message: "", meta: null, results });
}

export function fail(status: number, code: string, message = "실패", errors: unknown[] = []) {
  return HttpResponse.json(
    { success: false, code, code_no: status * 100 + 1, message, errors, request_id: "test" },
    { status },
  );
}

export const server = setupServer(http.get("*/users/me/", () => ok(operator)));
