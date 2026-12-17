from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

from django.db import transaction

from usage.models import CollectRun, DailyUsage
from usage.services.judge import judge
from usage.services.snapshot import load_inputs, to_ms

KST = ZoneInfo("Asia/Seoul")
KEEP_INCREMENTAL_DAYS = 7
ACCOUNTS_BY_TOOL = {DailyUsage.Tool.JIRA: "jira_accounts", DailyUsage.Tool.SMARTSHEET: "ss_accounts"}
STATUS_BY_JUDGEMENT = {
    "act": DailyUsage.Status.ACTIVE,
    "low": DailyUsage.Status.CAUTION,
    "none": DailyUsage.Status.UNUSED,
}


def from_ms(ms):
    if ms is None:
        return None
    return datetime.fromtimestamp(ms / 1000, tz=timezone.utc)


def usage_rows(day, tool, accounts):
    return [
        DailyUsage(
            day=day, tool=tool, user_key=user_key,
            status=STATUS_BY_JUDGEMENT[result["st"]], last_active_at=from_ms(result["last"]),
        )
        for user_key, result in accounts.items()
    ]


def today_kst(now):
    return now.astimezone(KST).date()


def recorded_today(now, tool):
    return DailyUsage.objects.filter(day=today_kst(now), tool=tool).exists()


def record(now, tools=tuple(ACCOUNTS_BY_TOOL)):
    now_ms = to_ms(now)
    judged = judge(*load_inputs(now_ms), now_ms)
    day = today_kst(now)
    rows = [row for tool in tools for row in usage_rows(day, tool, getattr(judged, ACCOUNTS_BY_TOOL[tool]))]
    with transaction.atomic():
        DailyUsage.objects.filter(day=day, tool__in=tools).delete()
        DailyUsage.objects.bulk_create(rows)
    return len(rows)


def cleanup(now):
    deleted, _ = CollectRun.objects.filter(
        kind=CollectRun.Kind.INCREMENTAL,
        status=CollectRun.Status.OK,
        started_at__lt=now - timedelta(days=KEEP_INCREMENTAL_DAYS),
    ).delete()
    return deleted
