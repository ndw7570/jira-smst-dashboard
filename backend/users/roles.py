from django.conf import settings

from core.models.audit import AuditEntry
from users import tier

ROLE_ALL = "all"

class RoleCodes:
    def __iter__(self):
        return iter(settings.ROLES)

    def __len__(self):
        return len(settings.ROLES)

    def __contains__(self, role) -> bool:
        return role in settings.ROLES

    def __repr__(self) -> str:
        return f"RoleCodes({tuple(settings.ROLES)})"


SEAT_ROLES = RoleCodes()
ALL_ROLES = SEAT_ROLES


def assignable_roles(target_tier: str) -> tuple[str, ...]:
    from users.models import UserProfile as _P

    if target_tier == _P.Tier.SYSTEM_ADMIN:
        return ()
    if target_tier == _P.Tier.ADMIN:
        return (ROLE_ALL, *SEAT_ROLES)
    return tuple(SEAT_ROLES)


def holds_every_role(user) -> bool:
    from users.models import UserProfile as _P

    return tier.tier_of(user) == _P.Tier.SYSTEM_ADMIN


def role_of(user) -> str | None:
    if user is None or not user.is_authenticated:
        return None
    profile = getattr(user, "profile", None)
    return profile.role if profile else None


def has_role(user, allowed) -> bool:
    if not allowed:
        return False
    if tier.has_full_power(user):
        return True
    return role_of(user) in allowed


def actor_name_of(user) -> str:
    full_name = user.get_full_name() if hasattr(user, "get_full_name") else ""
    return full_name or getattr(user, "username", "") or "system"


def actor_role_of(user, *, default: str | None = None) -> str:
    if holds_every_role(user):
        return AuditEntry.SYSTEM_ROLE
    if tier.has_full_power(user) and role_of(user) in (None, ROLE_ALL):
        return AuditEntry.SYSTEM_ROLE
    role = role_of(user)
    if role is None:
        if default is not None:
            return default
        raise ValueError("역할이 없는 계정의 행위는 기록할 수 없습니다")
    return role


def grantable_roles(user) -> tuple[str, ...]:
    return (*SEAT_ROLES, ROLE_ALL) if tier.has_full_power(user) else ()


def role_choices() -> list[tuple[str, str]]:
    return [*settings.ROLES.items(), (ROLE_ALL, "전체")]


def role_label(role: str | None) -> str:
    return dict(role_choices()).get(role, role or "")
