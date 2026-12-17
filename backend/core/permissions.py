from rest_framework.permissions import BasePermission

from users import tier
from users.roles import ALL_ROLES, has_role

NO_ONE: tuple[str, ...] = ()


def can_view_deleted(user) -> bool:
    return tier.at_least(user, tier.Tier.ADMIN)


class HasRole(BasePermission):
    message = "이 동작을 할 권한이 없습니다."

    def has_permission(self, request, view) -> bool:
        user = getattr(request, "user", None)
        if user is None or not user.is_authenticated:
            return False
        table = getattr(view, "allowed_roles", None)
        if not table:
            return False

        return has_role(user, self._allowed(table, view, request))

    @staticmethod
    def _allowed(table: dict, view, request) -> tuple[str, ...]:
        key = getattr(view, "action", None) or request.method.lower()
        if key in table:
            return table[key]
        return table.get("*", NO_ONE)
