from rest_framework.permissions import BasePermission

from users import tier


class IsOperatorOrAbove(BasePermission):
    message = "운영자 이상만 볼 수 있습니다."

    def has_permission(self, request, view) -> bool:
        user = getattr(request, "user", None)
        if user is None or not user.is_authenticated:
            return False
        return tier.at_least(user, tier.Tier.OPERATOR)


class IsSystemAdmin(BasePermission):
    message = "시스템 관리자만 할 수 있습니다."

    def has_permission(self, request, view) -> bool:
        user = getattr(request, "user", None)
        if user is None or not user.is_authenticated:
            return False
        return tier.tier_of(user) == tier.Tier.SYSTEM_ADMIN
