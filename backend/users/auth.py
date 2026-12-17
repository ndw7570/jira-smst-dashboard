from django.contrib.auth import get_user_model
from rest_framework.exceptions import AuthenticationFailed, PermissionDenied
from rest_framework_simplejwt.authentication import JWTAuthentication
from rest_framework_simplejwt.exceptions import InvalidToken
from rest_framework_simplejwt.serializers import TokenRefreshSerializer
from rest_framework_simplejwt.settings import api_settings
from rest_framework_simplejwt.tokens import RefreshToken
from rest_framework_simplejwt.utils import get_md5_hash_password

from users import provision

class TempPasswordGateAuthentication(JWTAuthentication):
    def authenticate(self, request):
        result = super().authenticate(request)
        if result is None:
            return None
        if provision.temp_password_expired(result[0]):
            raise AuthenticationFailed(
                "임시 비밀번호가 만료되었습니다. 관리자에게 재발급을 요청해 주세요.",
                code="temp_password_expired",
            )
        profile = getattr(result[0], "profile", None)
        view = getattr(getattr(request.resolver_match, "func", None), "view_class", None)
        if profile is not None and profile.must_change_password and not getattr(view, "open_with_temp_password", False):
            raise PermissionDenied("임시 비밀번호를 먼저 바꿔 주세요.", code="password_change_required")
        return result


def issue_tokens(user) -> dict:
    refresh = RefreshToken.for_user(user)
    return {"access": str(refresh.access_token), "refresh": str(refresh)}


def refresh_owner_id(token: RefreshToken) -> str:
    return str(token.get(api_settings.USER_ID_CLAIM))


def owns(token: RefreshToken, user) -> bool:
    return refresh_owner_id(token) == str(getattr(user, api_settings.USER_ID_FIELD))


class LiveUserRefreshSerializer(TokenRefreshSerializer):
    def validate(self, attrs):
        token = RefreshToken(attrs["refresh"])
        user = get_user_model().objects.filter(
            **{api_settings.USER_ID_FIELD: refresh_owner_id(token)}, is_active=True,
        ).first()
        if user is None:
            raise InvalidToken("계정이 없거나 잠겼습니다.")
        if token.get(api_settings.REVOKE_TOKEN_CLAIM) != get_md5_hash_password(user.password):
            raise InvalidToken("비밀번호가 바뀌어 다시 로그인해야 합니다.")
        return super().validate(attrs)
