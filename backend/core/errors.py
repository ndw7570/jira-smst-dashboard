from dataclasses import dataclass

from django.utils.translation import gettext_lazy as _


@dataclass(frozen=True)
class ErrorCode:
    name: str
    number: int
    status: int
    message: object


CODES: dict[str, ErrorCode] = {}


def add(code: ErrorCode) -> ErrorCode:
    if code.number // 100 != code.status:
        raise ValueError(f"{code.name}: 숫자 {code.number} 의 앞 세 자리가 HTTP {code.status} 와 다릅니다")
    if code.name in CODES:
        raise ValueError(f"{code.name}: 이미 있는 코드 이름입니다")
    clash = next((c.name for c in CODES.values() if c.number == code.number), None)
    if clash:
        raise ValueError(f"{code.name}: 숫자 {code.number} 를 {clash} 가 이미 씁니다")
    CODES[code.name] = code
    return code


for row in (
    ErrorCode("OK", 20000, 200, _("")),
    ErrorCode("CREATED", 20100, 201, _("")),
    ErrorCode("VALIDATION_FAILED", 40001, 400, _("입력값을 확인해 주세요.")),
    ErrorCode("UNKNOWN_QUERY_PARAM", 40002, 400, _("알 수 없는 검색 조건입니다.")),
    ErrorCode("INVALID_FILTER_VALUE", 40003, 400, _("검색 조건의 값이 올바르지 않습니다.")),
    ErrorCode("TOO_MANY_ROWS", 40004, 400, _("한 번에 받을 수 있는 행 수를 넘었습니다. 페이지로 나눠 받아 주세요.")),
    ErrorCode("AUTH_REQUIRED", 40101, 401, _("로그인이 필요합니다.")),
    ErrorCode("AUTH_FAILED", 40102, 401, _("인증에 실패했습니다.")),
    ErrorCode("TOKEN_INVALID", 40103, 401, _("토큰이 유효하지 않습니다. 다시 로그인해 주세요.")),
    ErrorCode("TEMP_PASSWORD_EXPIRED", 40104, 401, _("임시 비밀번호가 만료되었습니다.")),
    ErrorCode("PERMISSION_DENIED", 40301, 403, _("권한이 없습니다.")),
    ErrorCode("PASSWORD_CHANGE_REQUIRED", 40302, 403, _("임시 비밀번호를 먼저 바꿔 주세요.")),
    ErrorCode("SYSTEM_ADMIN_READONLY", 40303, 403, _("시스템 관리자 계정은 업무 데이터를 바꿀 수 없습니다.")),
    ErrorCode("NOT_FOUND", 40401, 404, _("찾는 대상이 없습니다.")),
    ErrorCode("METHOD_NOT_ALLOWED", 40501, 405, _("허용되지 않은 요청 방식입니다.")),
    ErrorCode("NOT_ACCEPTABLE", 40601, 406, _("요청한 응답 형식을 줄 수 없습니다.")),
    ErrorCode("STATE_CONFLICT", 40901, 409, _("지금 상태에서는 할 수 없습니다.")),
    ErrorCode("IN_USE", 40902, 409, _("사용 중이라 할 수 없습니다.")),
    ErrorCode("UNSUPPORTED_MEDIA_TYPE", 41501, 415, _("지원하지 않는 요청 형식입니다.")),
    ErrorCode("RATE_LIMITED", 42901, 429, _("요청이 너무 많습니다. 잠시 뒤 다시 시도해 주세요.")),
    ErrorCode("SERVER_ERROR", 50001, 500, _("서버 오류입니다. 잠시 뒤 다시 시도해 주세요.")),
):
    add(row)


def success_code(status: int) -> ErrorCode:
    return CODES["CREATED"] if status == 201 else CODES["OK"]
