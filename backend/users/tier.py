from django.contrib.auth import get_user_model
from django.db import transaction
from django.db.models import Q
from rest_framework import status
from rest_framework.exceptions import APIException, PermissionDenied

from users.models import UserProfile

Tier = UserProfile.Tier

RANK: dict[str, int] = {
    Tier.USER: 0,
    Tier.OPERATOR: 1,
    Tier.ADMIN: 2,
    Tier.SYSTEM_ADMIN: 3,
}

_FLAGS: dict[str, tuple[bool, bool]] = {
    Tier.SYSTEM_ADMIN: (True, True),
}


def _from_flags(user) -> str:
    return (
        Tier.SYSTEM_ADMIN
        if getattr(user, "is_superuser", False) and getattr(user, "is_staff", False)
        else Tier.USER
    )


def tier_of(user) -> str:
    if user is None or not getattr(user, "is_authenticated", False):
        return Tier.USER
    profile = getattr(user, "profile", None)
    stored = getattr(profile, "tier", None) or Tier.USER
    derived = _from_flags(user)
    return stored if RANK[stored] >= RANK[derived] else derived


def rank_of(user) -> int:
    return RANK[tier_of(user)]


def at_least(user, tier: str) -> bool:
    return rank_of(user) >= RANK[tier]


def can_manage(actor, target) -> bool:
    if is_master(actor) and is_master(target):
        return True
    if tier_of(actor) == Tier.ADMIN:
        return rank_of(target) <= RANK[Tier.ADMIN]
    return rank_of(target) < rank_of(actor)


class AlreadyRemoved(APIException):
    status_code = status.HTTP_409_CONFLICT
    error_code = "STATE_CONFLICT"
    default_detail = "삭제된 계정입니다."


def is_removed(user) -> bool:
    profile = getattr(user, "profile", None)
    return getattr(profile, "removed_at", None) is not None


def require_not_removed(target) -> None:
    if is_removed(target):
        raise AlreadyRemoved()


def outranks(actor, target) -> bool:
    return rank_of(target) < rank_of(actor)


def require_outranks(actor, target) -> None:
    require_not_removed(target)
    if not outranks(actor, target):
        raise PermissionDenied("자기보다 낮은 권한의 계정만 재발급할 수 있습니다.")


def require_can_manage(actor, target) -> None:
    require_not_removed(target)
    if not can_manage(actor, target):
        raise PermissionDenied("이 계정을 바꿀 권한이 없습니다.")


def other_system_admin_holders(target):
    return (
        get_user_model().objects.select_for_update()
        .filter(
            Q(pk__in=UserProfile.objects.filter(tier=Tier.SYSTEM_ADMIN).values("user_id"))
            | Q(is_superuser=True, is_staff=True),
            is_active=True,
        )
        .exclude(pk=target.pk)
    )


def other_system_admins_exist(target) -> bool:
    return other_system_admin_holders(target).exists()


def is_master(user) -> bool:
    return tier_of(user) == Tier.SYSTEM_ADMIN


def has_full_power(user) -> bool:
    return at_least(user, Tier.ADMIN)


@transaction.atomic
def set_tier(target, tier: str) -> None:
    if tier not in RANK:
        raise ValueError(f"없는 등급입니다: {tier}")

    profile, _ = UserProfile.objects.get_or_create(user=target)
    profile.tier = tier
    profile.save(update_fields=["tier"])

    is_superuser, is_staff = _FLAGS.get(tier, (False, False))
    target.is_superuser = is_superuser
    target.is_staff = is_staff
    target.save(update_fields=["is_superuser", "is_staff"])


def grantable_tiers(actor) -> tuple[str, ...]:
    if not has_full_power(actor):
        return ()
    if tier_of(actor) == Tier.ADMIN:
        return tuple(t for t, rank in RANK.items() if rank <= RANK[Tier.ADMIN])
    mine = rank_of(actor)
    return tuple(t for t, rank in RANK.items() if rank < mine)
