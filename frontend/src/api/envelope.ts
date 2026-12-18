export interface FieldError {
  field: string | null;
  code: string;
  message: string;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly errors: FieldError[];
  readonly retryAfter: number | null;

  constructor(status: number, code: string, message: string, errors: FieldError[] = [], retryAfter: number | null = null) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.errors = errors;
    this.retryAfter = retryAfter;
  }
}

export const networkFailureMessage = "서버에 연결하지 못했습니다. 잠시 뒤 다시 시도하세요";

interface Envelope {
  success: boolean;
  code: string;
  message: string;
  results?: unknown;
  errors?: FieldError[];
}

function isEnvelope(body: unknown): body is Envelope {
  return typeof body === "object" && body !== null && "success" in body && "code" in body;
}

function retryAfterOf(response: Response) {
  const seconds = Number.parseInt(response.headers.get("Retry-After") ?? "", 10);
  return Number.isFinite(seconds) && seconds > 0 ? seconds : null;
}

export async function unwrap<T>(response: Response): Promise<T> {
  const body: unknown = await response.json().catch(() => null);
  if (!isEnvelope(body)) {
    throw new ApiError(response.status, "UNKNOWN_RESPONSE", `서버가 알 수 없는 응답을 보냈습니다 (HTTP ${response.status})`);
  }
  if (!response.ok || !body.success) {
    throw new ApiError(response.status, body.code, body.message, body.errors ?? [], retryAfterOf(response));
  }
  return body.results as T;
}
