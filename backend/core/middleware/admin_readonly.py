from django.http import JsonResponse

from core.errors import CODES
from core.exceptions import error_body

SAFE_METHODS = frozenset({"GET", "HEAD", "OPTIONS", "TRACE"})
ADMIN_PREFIX = "/admin/"
OPEN_ADMIN_PATHS = ("/admin/login/", "/admin/logout/")

WHY = "관리 화면은 읽기 전용입니다. 변경은 감사 기록이 남는 API 로 해 주세요."


class AdminReadOnlyMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        if (
            request.method not in SAFE_METHODS
            and request.path.startswith(ADMIN_PREFIX)
            and not request.path.startswith(OPEN_ADMIN_PATHS)
        ):
            return JsonResponse(error_body(CODES["PERMISSION_DENIED"], request, WHY), status=403)
        return self.get_response(request)
