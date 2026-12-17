import logging

from django.conf import settings
from django.contrib.auth import get_user_model
from django.db import transaction
from google.auth.exceptions import GoogleAuthError
from google.auth.transport.requests import Request
from google.oauth2 import id_token
from django.utils.translation import gettext_lazy as _
from rest_framework.exceptions import APIException

from core import errors
from users.models import UserProfile

User = get_user_model()
logger = logging.getLogger(__name__)

ISSUERS = ("accounts.google.com", "https://accounts.google.com")

DISABLED = errors.add(errors.ErrorCode("GOOGLE_LOGIN_DISABLED", 40402, 404, _("Google 로그인이 준비되지 않았습니다.")))
TOKEN_INVALID = errors.add(errors.ErrorCode("GOOGLE_TOKEN_INVALID", 40105, 401, _("Google 로그인 정보가 올바르지 않습니다.")))
DOMAIN_NOT_ALLOWED = errors.add(errors.ErrorCode("DOMAIN_NOT_ALLOWED", 40304, 403, _("회사 Google 계정으로만 로그인할 수 있습니다.")))
ACCOUNT_LOCKED = errors.add(errors.ErrorCode("ACCOUNT_LOCKED", 40305, 403, _("잠긴 계정입니다. 관리자에게 문의해 주세요.")))


class GoogleLoginError(APIException):
    def __init__(self, code: errors.ErrorCode):
        self.status_code = code.status
        self.error_code = code.name
        super().__init__(str(code.message))


def enabled() -> bool:
    return bool(settings.GOOGLE_CLIENT_ID and settings.GOOGLE_ALLOWED_DOMAIN)


def verify(credential: str) -> str:
    try:
        claims = id_token.verify_oauth2_token(credential, Request(), settings.GOOGLE_CLIENT_ID)
    except (ValueError, GoogleAuthError) as exc:
        logger.warning("Google ID 토큰 검증 실패: %s", type(exc).__name__)
        raise GoogleLoginError(TOKEN_INVALID) from None
    email = str(claims.get("email") or "").strip().lower()
    if claims.get("iss") not in ISSUERS or claims.get("email_verified") is not True or not email:
        raise GoogleLoginError(TOKEN_INVALID)
    if str(claims.get("hd") or "").lower() != settings.GOOGLE_ALLOWED_DOMAIN.lower():
        raise GoogleLoginError(DOMAIN_NOT_ALLOWED)
    return email


@transaction.atomic
def find_or_create(email: str):
    user = User.objects.filter(email__iexact=email).order_by("pk").first()
    if user is None:
        user = User.objects.filter(username__iexact=email).order_by("pk").first()
    if user is None:
        user = User(username=email, email=email)
        user.set_unusable_password()
        user.save()
        UserProfile.objects.create(user=user, role=None)
    if not user.is_active:
        raise GoogleLoginError(ACCOUNT_LOCKED)
    return user
