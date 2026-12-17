from datetime import datetime, timedelta

from django.conf import settings

from usage.models import Activity
from usage.services.api_time import KST, kst_day


def record(rows):
    if rows:
        Activity.objects.bulk_create(rows, ignore_conflicts=True)


def backfill_start(now):
    first_day = kst_day(now) - timedelta(days=settings.ACTIVITY_BACKFILL_DAYS)
    return datetime(first_day.year, first_day.month, first_day.day, tzinfo=KST)
