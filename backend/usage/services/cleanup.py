from datetime import datetime, timedelta

from usage.models import CollectRun

KEEP_INCREMENTAL_DAYS = 7


def cleanup(now: datetime) -> int:
    deleted, _ = CollectRun.objects.filter(
        kind=CollectRun.Kind.INCREMENTAL,
        status=CollectRun.Status.OK,
        started_at__lt=now - timedelta(days=KEEP_INCREMENTAL_DAYS),
    ).delete()
    return deleted
