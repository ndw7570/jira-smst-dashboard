import logging

from django.utils import timezone

from usage.models import CollectRun

INTERRUPTED_ERROR = "수집기 재시작으로 중단"

logger = logging.getLogger(__name__)


def close_stale(now):
    stale = CollectRun.objects.filter(status=CollectRun.Status.RUNNING, started_at__lt=now)
    closed = stale.update(status=CollectRun.Status.FAILED, finished_at=timezone.now(), error=INTERRUPTED_ERROR)
    if closed:
        logger.warning("재시작으로 중단된 회차 %s 개를 실패로 닫았습니다", closed)
    return closed


def exclude_from(runs):
    return runs.exclude(error=INTERRUPTED_ERROR)
