import logging

from django.conf import settings
from django.contrib.auth import get_user_model
from django.db import IntegrityError, transaction
from google.auth.exceptions import GoogleAuthError, TransportError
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
ACCOUNT_CONFLICT = errors.add(errors.ErrorCode("GOOGLE_ACCOUNT_CONFLICT", 40903, 409, _("이미 있는 아이디입니다")))
UNAVAILABLE = errors.add(errors.ErrorCode("GOOGLE_UNAVAILABLE", 50301, 503, _("Google 로그인에 연결하지 못했습니다")))
ACCOUNT_LOCKED = errors.add(errors.ErrorCode("ACCOUNT_LOCKED", 40305, 403, _("잠긴 계정입니다. 관리자에게 문의하세요")))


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
    except TransportError as exc:
        logger.error("Google 인증서 조회 실패: %s", type(exc).__name__)
        raise GoogleLoginError(UNAVAILABLE) from None
    except (ValueError, GoogleAuthError) as exc:
        logger.warning("Google ID 토큰 검증 실패: %s", type(exc).__name__)
        raise GoogleLoginError(TOKEN_INVALID) from None
    email = str(claims.get("email") or "").strip().lower()
    if claims.get("iss") not in ISSUERS or claims.get("email_verified") is not True or not email:
        raise GoogleLoginError(TOKEN_INVALID)
    if str(claims.get("hd") or "").lower() != settings.GOOGLE_ALLOWED_DOMAIN.lower():
        raise GoogleLoginError(DOMAIN_NOT_ALLOWED)
    return email


def _by_email(email: str) -> list:
    return list(User.objects.filter(email__iexact=email).order_by("pk"))


def _create(email: str):
    with transaction.atomic():
        user = User(username=email, email=email)
        user.set_unusable_password()
        user.save()
        UserProfile.objects.create(user=user, role=None)
    return user


def _conflict(pks) -> GoogleLoginError:
    logger.warning("Google 로그인 계정 충돌: 계정 pk %s", sorted(pks))
    return GoogleLoginError(ACCOUNT_CONFLICT)


def single_by_email(email: str):
    matches = list(User.objects.filter(email__iexact=email)[:2])
    return matches[0] if len(matches) == 1 else None


def _single(matches):
    if len(matches) > 1:
        raise _conflict(u.pk for u in matches)
    return matches[0]


def find_or_create(email: str):
    matches = _by_email(email)
    if matches:
        user = _single(matches)
    else:
        same_username = list(User.objects.filter(username__iexact=email).values_list("pk", flat=True))
        if same_username:
            raise _conflict(same_username)
        try:
            user = _create(email)
        except IntegrityError:
            rematched = _by_email(email)
            if not rematched:
                raise
            user = _single(rematched)
    if not user.is_active:
        raise GoogleLoginError(ACCOUNT_LOCKED)
    return user
