import math
from datetime import datetime, timedelta

from django.db import connection, transaction

from usage.models import CollectRequest, CollectRun

TOOLS = (CollectRun.Tool.JIRA, CollectRun.Tool.SMARTSHEET)
LOCK_KEYS = {CollectRun.Tool.JIRA: 2113, CollectRun.Tool.SMARTSHEET: 2114}
REQUEST_GAP = timedelta(seconds=60)
ALREADY_REQUESTED = "이미 요청돼 있습니다"
FULL_RUNNING = "전체 수집 중입니다"
TOO_SOON = "{seconds}초 뒤 다시 요청하세요"


class CollectWait(Exception):
    def __init__(self, message: str, seconds: int):
        super().__init__(message)
        self.message = message
        self.seconds = seconds


def lock_tool(tool: str) -> None:
    with connection.cursor() as cursor:
        cursor.execute("SELECT pg_advisory_xact_lock(%s)", [LOCK_KEYS[tool]])


def pending(tool: str):
    return CollectRequest.objects.filter(tool=tool, run__isnull=True)


def has_pending(tool: str) -> bool:
    return pending(tool).exists()


def remaining_seconds(last_requested_at: datetime | None, now: datetime) -> int | None:
    if last_requested_at is None or now - last_requested_at >= REQUEST_GAP:
        return None
    return max(1, math.ceil((REQUEST_GAP - (now - last_requested_at)).total_seconds()))


def full_running(tool: str) -> bool:
    return CollectRun.objects.filter(
        tool=tool, kind=CollectRun.Kind.FULL, status=CollectRun.Status.RUNNING,
    ).exists()


def accept(tool: str, user, now: datetime) -> CollectRequest:
    with transaction.atomic():
        lock_tool(tool)
        last = (
            CollectRequest.objects.filter(tool=tool).order_by("-requested_at")
            .values_list("requested_at", flat=True).first()
        )
        remaining = remaining_seconds(last, now)
        seconds = remaining or int(REQUEST_GAP.total_seconds())
        if has_pending(tool):
            raise CollectWait(ALREADY_REQUESTED, seconds)
        if full_running(tool):
            raise CollectWait(FULL_RUNNING, seconds)
        if remaining is not None:
            raise CollectWait(TOO_SOON.format(seconds=remaining), remaining)
        return CollectRequest.objects.create(tool=tool, requested_at=now, requested_by=user)


def link_pending(tool: str, run: CollectRun) -> int:
    return pending(tool).update(run=run)


def create_run(tool: str, kind: str, now: datetime) -> CollectRun:
    with transaction.atomic():
        lock_tool(tool)
        run = CollectRun.objects.create(kind=kind, tool=tool, started_at=now, status=CollectRun.Status.RUNNING)
        if kind == CollectRun.Kind.FULL:
            link_pending(tool, run)
        return run
