import logging

from django.db import migrations
from django.db.models import Exists, OuterRef

logger = logging.getLogger(__name__)

LEFT_REASONS = ["inactive", "unassigned", "declined", "seat_changed", "other"]


def forward(apps, schema_editor):
    AccountEvent = apps.get_model("usage", "AccountEvent")
    leaving = AccountEvent.objects.filter(kind="removed", reason__in=LEFT_REASONS)
    unnamed = AccountEvent.objects.filter(kind="changed", reason__isnull=True)
    logger.warning(
        "0007: 바꾸기 전 account_event %d줄 중 removed → changed %d줄, changed 사유 없음 → seat_changed %d줄",
        AccountEvent.objects.count(), leaving.count(), unnamed.count(),
    )
    leaving.update(kind="changed", source="snapshot")
    unnamed.update(reason="seat_changed")


def listed_that_day(apps):
    AccountDay = apps.get_model("usage", "AccountDay")
    return Exists(AccountDay.objects.filter(day=OuterRef("day"), tool=OuterRef("tool"), user_key=OuterRef("user_key")))


def backward(apps, schema_editor):
    AccountEvent = apps.get_model("usage", "AccountEvent")
    permission = AccountEvent.objects.filter(reason="permission")
    reactivated = AccountEvent.objects.filter(reason="reactivated")
    changed = AccountEvent.objects.annotate(kept=listed_that_day(apps)).filter(kind="changed")
    kept_seat = AccountEvent.objects.filter(id__in=changed.filter(kept=True, reason="seat_changed").values("id"))
    left = AccountEvent.objects.filter(id__in=changed.filter(kept=False, reason__in=LEFT_REASONS).values("id"))
    logger.warning(
        "0007 되돌리기: 바꾸기 전 account_event %d줄. permission %d줄(그중 audit %d줄)을 지우고, "
        "reactivated → added %d줄, changed → removed %d줄, 목록에 남은 seat_changed → 사유 없음 %d줄",
        AccountEvent.objects.count(), permission.count(), permission.filter(source="audit").count(),
        reactivated.count(), left.count(), kept_seat.count(),
    )
    permission.delete()
    reactivated.update(kind="added", reason=None)
    left_ids = list(left.values_list("id", flat=True))
    kept_seat.update(reason=None)
    AccountEvent.objects.filter(id__in=left_ids).update(kind="removed")


class Migration(migrations.Migration):

    dependencies = [
        ("usage", "0006_account_state_jira_audit"),
    ]

    operations = [
        migrations.RunPython(forward, backward),
    ]
