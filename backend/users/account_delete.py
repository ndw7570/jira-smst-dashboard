from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied

from users import tier
from users.models import UserProfile

REMOVED_PREFIX = "deleted-"


def removed_username(user) -> str:
    return f"{REMOVED_PREFIX}{user.pk}"


@transaction.atomic
def delete_account(actor, target) -> None:
    if actor.pk == target.pk:
        raise PermissionDenied("자기 계정은 지울 수 없습니다. 다른 관리자에게 요청해 주세요.")
    tier.require_can_manage(actor, target)
    if tier.is_master(target):
        raise PermissionDenied("시스템 관리자 계정은 지울 수 없습니다.")

    target.username = removed_username(target)
    target.email = ""
    target.first_name = ""
    target.last_name = ""
    target.is_active = False
    target.is_staff = False
    target.is_superuser = False
    target.set_unusable_password()
    target.save()
    UserProfile.objects.update_or_create(
        user=target,
        defaults={
            "role": None,
            "tier": UserProfile.Tier.USER,
            "must_change_password": False,
            "temp_password_expires_at": None,
            "removed_at": timezone.now(),
        },
    )
