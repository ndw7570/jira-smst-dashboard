from django.conf import settings
from django.http import JsonResponse
from rest_framework_simplejwt.authentication import JWTAuthentication

from core.errors import CODES
from core.exceptions import error_body
from users import tier as tier_svc
from users.models import UserProfile

SAFE_METHODS = frozenset({"GET", "HEAD", "OPTIONS", "TRACE"})

OPEN_PREFIXES = ("/users/", "/admin/login/", "/admin/logout/")

WHY = (
    "시스템 관리자 계정은 권한 부여와 조회만 할 수 있습니다. "
    "업무는 본인 업무 계정으로 처리해 주세요."
)


def _identities(request) -> list:
    found = []
    user = getattr(request, "user", None)
    if user is not None and user.is_authenticated:
        found.append(user)
    try:
        got = JWTAuthentication().authenticate(request)
    except Exception:
        got = None
    if got is not None:
        found.append(got[0])
    return found


def _is_system_admin(request) -> bool:
    return any(tier_svc.tier_of(user) == UserProfile.Tier.SYSTEM_ADMIN for user in _identities(request))


class SystemAdminReadOnlyMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        if (
            request.method not in SAFE_METHODS
            and not request.path.startswith(OPEN_PREFIXES)
            and request.path not in getattr(settings, "SYSTEM_ADMIN_WRITABLE_PATHS", ())
            and _is_system_admin(request)
        ):
            return JsonResponse(error_body(CODES["SYSTEM_ADMIN_READONLY"], request, WHY), status=403)

        return self.get_response(request)
