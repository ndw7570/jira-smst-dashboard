from datetime import datetime, timedelta

from usage.models import CollectRequest, CollectRun
from users import login_log

KEEP_INCREMENTAL_DAYS = 7
KEEP_LINKED_REQUEST_DAYS = 7


def cleanup(now: datetime) -> int:
    runs, _ = CollectRun.objects.filter(
        kind=CollectRun.Kind.INCREMENTAL,
        status=CollectRun.Status.OK,
        started_at__lt=now - timedelta(days=KEEP_INCREMENTAL_DAYS),
    ).delete()
    requests, _ = CollectRequest.objects.filter(
        run__isnull=False, run__finished_at__lt=now - timedelta(days=KEEP_LINKED_REQUEST_DAYS),
    ).delete()
    return runs + requests + login_log.prune(now)
