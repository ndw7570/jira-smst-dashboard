from django.contrib.auth import get_user_model
from django.db import transaction
from django.db.models import QuerySet
from rest_framework import status
from rest_framework.exceptions import (
    APIException, AuthenticationFailed, NotFound, PermissionDenied, ValidationError,
)
from rest_framework.generics import get_object_or_404
from rest_framework.permissions import AllowAny, BasePermission, IsAuthenticated
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView
from drf_spectacular.utils import extend_schema, inline_serializer
from rest_framework import serializers
from rest_framework_simplejwt.exceptions import InvalidToken, TokenError
from rest_framework_simplejwt.tokens import RefreshToken
from rest_framework_simplejwt.views import TokenObtainPairView, TokenRefreshView, TokenVerifyView

from core.views.response import EnvelopeMixin, success_response
from core import audit
from core.models.audit import AuditEntry

from . import account_delete, google_login, login_log
from .auth import issue_tokens, owns
from . import tier as tier_svc

from .roles import assignable_roles, grantable_roles, role_label
from .models import UserProfile
from . import provision
from .serializers import (
    AccountActiveSerializer,
    TierAssignSerializer,
    AccountCreateSerializer,
    AccountSerializer,
    GoogleLoginSerializer,
    LoginSerializer,
    LogoutSerializer,
    MeSerializer,
    PasswordChangeSerializer,
    RoleAssignSerializer,
)
from .throttles import LoginRateThrottle

User = get_user_model()


class EnvelopedTokenRefreshView(EnvelopeMixin, TokenRefreshView):
    pass


class EnvelopedTokenVerifyView(EnvelopeMixin, TokenVerifyView):
    pass


class RecordsLogin:
    login_method = ""

    def dispatch(self, request, *args, **kwargs):
        self.login_outcome = None
        with transaction.atomic():
            response = super().dispatch(request, *args, **kwargs)
        if self.login_outcome is not None:
            login_id, user, fail_reason = self.login_outcome
            login_log.record(request, login_id, self.login_method, user, fail_reason)
        return response

    def note_login(self, login_id: str, user=None, fail_reason: str | None = None) -> None:
        self.login_outcome = (login_id, user, fail_reason)


class ThrottledTokenObtainPairView(RecordsLogin, EnvelopeMixin, TokenObtainPairView):
    throttle_classes = [LoginRateThrottle]
    serializer_class = LoginSerializer
    login_method = login_log.Method.PASSWORD

    def login_id(self, request) -> str:
        return login_log.typed_id(request, User.USERNAME_FIELD)

    def throttled(self, request, wait):
        login_id = self.login_id(request)
        self.note_login(login_id, login_log.user_by_login_id(login_id), login_log.Reason.THROTTLED)
        super().throttled(request, wait)

    def post(self, request: Request, *args, **kwargs) -> Response:
        login_id = self.login_id(request)
        try:
            response = super().post(request, *args, **kwargs)
        except (AuthenticationFailed, InvalidToken) as error:
            user = login_log.user_by_login_id(login_id)
            self.note_login(login_id, user, login_log.password_fail_reason(user, error.get_codes()))
            raise
        self.note_login(login_id, login_log.user_by_login_id(login_id))
        return response


GOOGLE_FAIL_REASONS = {
    google_login.DISABLED.name: login_log.Reason.GOOGLE_OFF,
    google_login.ACCOUNT_LOCKED.name: login_log.Reason.LOCKED,
}


class GoogleLoginView(RecordsLogin, APIView):
    authentication_classes = []
    permission_classes = [AllowAny]
    throttle_classes = [LoginRateThrottle]
    serializer_class = GoogleLoginSerializer
    login_method = login_log.Method.GOOGLE

    def throttled(self, request, wait):
        self.note_login("", None, login_log.Reason.THROTTLED)
        super().throttled(request, wait)

    def post(self, request: Request) -> Response:
        email = ""
        try:
            if not google_login.enabled():
                raise google_login.GoogleLoginError(google_login.DISABLED)
            body = GoogleLoginSerializer(data=request.data)
            body.is_valid(raise_exception=True)
            email = google_login.verify(body.validated_data["credential"])
            user = google_login.find_or_create(email)
        except google_login.GoogleLoginError as error:
            reason = GOOGLE_FAIL_REASONS.get(error.error_code, login_log.Reason.GOOGLE_DENIED)
            self.note_login(email, google_login.single_by_email(email) if email else None, reason)
            raise
        self.note_login(email, user)
        return success_response(issue_tokens(user))


class MeView(APIView):
    open_with_temp_password = True
    permission_classes = [IsAuthenticated]
    serializer_class = MeSerializer

    def get(self, request: Request) -> Response:
        return success_response(MeSerializer(request.user).data)


class PasswordChangeView(APIView):
    open_with_temp_password = True
    permission_classes = [IsAuthenticated]
    serializer_class = PasswordChangeSerializer

    def post(self, request: Request) -> Response:
        body = PasswordChangeSerializer(data=request.data)
        body.is_valid(raise_exception=True)

        provision.change_password(
            request.user,
            current=body.validated_data["current_password"],
            new=body.validated_data["new_password"],
        )
        audit.record(request.user, "비밀번호 변경", target=request.user, default_role=AuditEntry.SELF_ROLE)
        return success_response({"must_change_password": False, **issue_tokens(request.user)})


class LogoutView(APIView):
    open_with_temp_password = True
    permission_classes = [IsAuthenticated]
    serializer_class = LogoutSerializer

    def post(self, request: Request) -> Response:
        body = LogoutSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        try:
            token = RefreshToken(body.validated_data["refresh"])
        except TokenError as error:
            raise ValidationError({"refresh": str(error)}) from error
        if not owns(token, request.user):
            raise PermissionDenied("자기 토큰만 로그아웃할 수 있습니다.")
        token.blacklist()
        return success_response({"logged_out": True})


class CanGrantRole(BasePermission):
    message = "역할을 부여할 권한이 없습니다."

    def has_permission(self, request: Request, view: APIView) -> bool:
        return bool(grantable_roles(request.user))


class CanResetPassword(BasePermission):
    message = "비밀번호를 재발급할 권한이 없습니다."

    def has_permission(self, request: Request, view: APIView) -> bool:
        return tier_svc.at_least(request.user, UserProfile.Tier.ADMIN)


class CanGrantTier(BasePermission):
    message = "권한을 세울 자격이 없습니다."

    def has_permission(self, request: Request, view: APIView) -> bool:
        return bool(tier_svc.grantable_tiers(request.user))


class Conflict(APIException):
    status_code = status.HTTP_409_CONFLICT
    error_code = "STATE_CONFLICT"


_TIER_NAME = dict(UserProfile.Tier.choices)


def _audit(actor, action: str, detail: str, target) -> None:
    audit.record(actor, action, detail, target=target)


class AccountListView(APIView):
    permission_classes = [IsAuthenticated, CanGrantRole]
    serializer_class = AccountSerializer

    def post(self, request: Request) -> Response:
        body = AccountCreateSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        role = body.validated_data["role"]

        if role not in grantable_roles(request.user):
            raise PermissionDenied(f"「{role}」 역할을 부여할 권한이 없습니다.")
        if role not in assignable_roles(UserProfile.Tier.USER):
            raise PermissionDenied(f"「{role_label(role)}」 역할은 새 계정(일반사용자)에 줄 수 없습니다.")

        user, temp_password = provision.create_account(
            login_id=body.validated_data["login_id"], role=role,
        )
        _audit(request.user, "접속 계정 발급", f"#{user.pk} · 역할 {role}", user)
        return success_response(
            {
                **AccountSerializer(user).data,
                "temp_password": temp_password,
                "temp_password_days": provision.TEMP_PASSWORD_DAYS,
            },
            status=status.HTTP_201_CREATED,
        )

    def get(self, request: Request) -> Response:
        accounts = self._visible_to(request.user)
        return success_response(
            AccountSerializer(accounts, many=True).data, many=True,
        )

    @staticmethod
    def _visible_to(user) -> QuerySet:
        qs = User.objects.select_related("profile").order_by("username")
        return qs


class RoleAssignView(APIView):
    permission_classes = [IsAuthenticated, CanGrantRole]
    serializer_class = RoleAssignSerializer

    def patch(self, request: Request, pk: int) -> Response:
        body = RoleAssignSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        role = body.validated_data["role"]

        target = get_object_or_404(User.objects.select_related("profile"), pk=pk)
        self._guard(request.user, target, role)

        UserProfile.objects.update_or_create(user=target, defaults={"role": role})
        target.refresh_from_db()

        if target.pk != request.user.pk:
            _audit(
                request.user,
                "역할 부여" if role else "역할 회수",
                f"#{target.pk} → {role_label(role) if role else '없음'}",
                target,
            )

        return success_response(AccountSerializer(target).data)

    @staticmethod
    def _guard(actor, target, role: str | None) -> None:
        allowed = grantable_roles(actor)

        if role is not None and role not in allowed:
            raise PermissionDenied(f"「{role}」 역할을 부여할 권한이 없습니다.")

        if target.pk != actor.pk:
            tier_svc.require_can_manage(actor, target)

        target_tier = tier_svc.tier_of(target)
        if role is not None and role not in assignable_roles(target_tier):
            why = ("" if assignable_roles(target_tier)
                   else " 그 자리는 업무를 보는 자리가 아닙니다.")
            raise PermissionDenied(
                f"「{role_label(role)}」 역할은 "
                f"{_TIER_NAME[target_tier]} 권한에 줄 수 없습니다.{why}",
            )


class TierAssignView(APIView):
    permission_classes = [IsAuthenticated, CanGrantTier]
    serializer_class = TierAssignSerializer

    @transaction.atomic
    def patch(self, request: Request, pk: int) -> Response:
        body = TierAssignSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        tier = body.validated_data["tier"]

        target = get_object_or_404(User.objects.select_related("profile"), pk=pk)
        self._guard(request.user, target, tier)

        before = tier_svc.tier_of(target)
        if before == tier:
            raise Conflict("이미 그 권한입니다.")

        tier_svc.set_tier(target, tier)

        _audit(
            request.user, "권한 변경",
            f"#{target.pk} · {_TIER_NAME[before]} → {_TIER_NAME[tier]}",
            target,
        )
        return success_response(AccountSerializer(target).data)

    @staticmethod
    def _guard(actor, target, tier: str) -> None:
        if actor.pk == target.pk:
            raise PermissionDenied(
                "자기 권한은 바꿀 수 없습니다. 다른 관리자에게 요청하세요",
            )

        allowed = tier_svc.grantable_tiers(actor)
        if tier not in allowed:
            raise PermissionDenied(
                f"「{_TIER_NAME[tier]}」 권한을 세울 자격이 없습니다. "
                "자기보다 낮은 권한만 줄 수 있습니다.",
            )

        tier_svc.require_can_manage(actor, target)

        if (
            tier_svc.tier_of(target) == UserProfile.Tier.SYSTEM_ADMIN
            and not tier_svc.other_system_admins_exist(target)
        ):
            raise Conflict(
                "마지막 시스템 관리자 계정입니다. "
                "먼저 다른 계정을 시스템 관리자로 세워 주세요.",
            )

        if tier != UserProfile.Tier.USER and not target.is_active:
            raise Conflict("잠긴 계정입니다. 먼저 계정을 열어 주세요.")


class PasswordResetView(APIView):
    permission_classes = [IsAuthenticated, CanResetPassword]

    @extend_schema(request=None, responses=inline_serializer("PasswordResetResult", {
        "username": serializers.CharField(),
        "temp_password": serializers.CharField(),
        "temp_password_days": serializers.IntegerField(),
    }))
    def post(self, request: Request, pk: int) -> Response:
        user = User.objects.filter(pk=pk).first()
        if user is None:
            raise NotFound("없는 계정입니다.")
        if user.pk != request.user.pk:
            tier_svc.require_outranks(request.user, user)

        password = provision.reset_password(user, by=request.user)
        return success_response({
            "username": user.username,
            "temp_password": password,
            "temp_password_days": provision.TEMP_PASSWORD_DAYS,
        })


class AccountActiveView(APIView):
    permission_classes = [IsAuthenticated, CanGrantRole]
    serializer_class = AccountActiveSerializer

    def patch(self, request: Request, pk: int) -> Response:
        body = AccountActiveSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        is_active = body.validated_data["is_active"]
        reason = body.validated_data["reason"].strip()
        if not reason:
            raise ValidationError({"reason": "사유를 적어 주세요."})

        target = get_object_or_404(User.objects.select_related("profile"), pk=pk)
        self._guard(request.user, target)

        if target.is_active == is_active:
            raise Conflict("이미 그 상태입니다.")

        target.is_active = is_active
        target.save(update_fields=["is_active"])

        _audit(
            request.user,
            "계정 다시 열기" if is_active else "계정 잠금",
            f"#{target.pk} · {reason}",
            target,
        )
        return success_response(AccountSerializer(target).data)

    @staticmethod
    def _guard(actor, target) -> None:
        if actor.pk == target.pk:
            raise PermissionDenied("자기 계정은 잠글 수 없습니다. 다른 관리자에게 요청하세요")
        tier_svc.require_can_manage(actor, target)
        if tier_svc.is_master(target):
            raise PermissionDenied("시스템 관리자 계정은 잠글 수 없습니다.")


class AccountDeleteView(APIView):
    permission_classes = [IsAuthenticated, CanGrantRole]

    @extend_schema(responses=inline_serializer("AccountDeleteResult", {
        "id": serializers.IntegerField(),
        "anonymized": serializers.BooleanField(),
    }))
    def delete(self, request: Request, pk: int) -> Response:
        target = get_object_or_404(User.objects.select_related("profile"), pk=pk)
        said = f"#{target.pk}"

        with transaction.atomic():
            account_delete.delete_account(request.user, target)
            _audit(request.user, "계정 삭제", f"{said} · 잠금 + 익명화", target)

        return success_response({"id": pk, "anonymized": True}, "계정을 잠그고 개인정보를 지웠습니다.")
