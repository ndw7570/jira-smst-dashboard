from django.conf import settings
from django.contrib.auth import get_user_model
from rest_framework import serializers
from rest_framework.exceptions import AuthenticationFailed
from rest_framework_simplejwt.serializers import TokenObtainPairSerializer

from users.models import UserProfile
from users import tier as tier_svc
from users.roles import grantable_roles, role_choices, role_of


User = get_user_model()

class MeSerializer(serializers.ModelSerializer):
    role = serializers.SerializerMethodField()
    grantable_roles = serializers.SerializerMethodField()
    tier = serializers.SerializerMethodField()
    must_change_password = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = (
            "id", "username", "email", "role", "is_superuser",
            "tier",
            "grantable_roles", "must_change_password",
        )

    def get_tier(self, obj) -> str:
        return tier_svc.tier_of(obj)

    def get_must_change_password(self, obj) -> bool:
        profile = getattr(obj, "profile", None)
        return bool(profile and profile.must_change_password)

    def get_role(self, obj) -> str | None:
        return role_of(obj)

    def get_grantable_roles(self, obj) -> list[str]:
        return list(grantable_roles(obj))

    def to_representation(self, instance):
        data = super().to_representation(instance)
        if tier_svc.at_least(instance, UserProfile.Tier.ADMIN):
            data["people_work_enabled"] = settings.PEOPLE_WORK_ENABLED
        return data


class AccountCreateSerializer(serializers.Serializer):
    login_id = serializers.CharField(max_length=150)
    role = serializers.ChoiceField(choices=())

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.fields["role"].choices = role_choices()


class AccountSerializer(serializers.ModelSerializer):
    role = serializers.SerializerMethodField()
    tier = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = (
            "id", "username", "email", "role",
            "is_superuser", "tier", "is_active",
        )

    def get_tier(self, obj) -> str:
        return tier_svc.tier_of(obj)

    def get_role(self, obj) -> str | None:
        profile = getattr(obj, "profile", None)
        return profile.role if profile else None


class TierAssignSerializer(serializers.Serializer):
    tier = serializers.ChoiceField(choices=UserProfile.Tier.choices)


class RoleAssignSerializer(serializers.Serializer):
    role = serializers.ChoiceField(
        choices=(), allow_null=True,
    )

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.fields["role"].choices = role_choices()


class PasswordChangeSerializer(serializers.Serializer):
    current_password = serializers.CharField()
    new_password = serializers.CharField()


class GoogleLoginSerializer(serializers.Serializer):
    credential = serializers.CharField()


class LogoutSerializer(serializers.Serializer):
    refresh = serializers.CharField()


class LoginSerializer(TokenObtainPairSerializer):
    def validate(self, attrs):
        data = super().validate(attrs)

        from users import provision

        if provision.temp_password_expired(self.user):
            raise AuthenticationFailed(
                "임시 비밀번호 사용 기한이 지났습니다. 담당자에게 재발급을 요청하세요",
                code="temp_password_expired",
            )
        return data


class AccountActiveSerializer(serializers.Serializer):
    is_active = serializers.BooleanField()
    reason = serializers.CharField()
