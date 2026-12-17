import logging
import time
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

from django.db import connection, transaction
from django.utils import timezone

from usage.models import CollectRun
from usage.services import daily_usage, full_jira, full_smartsheet, incremental
from usage.services.http import ApiCallError
from usage.services.jira_api import JiraApi, jira_http
from usage.services.settings_view import CONFIG_ERROR_PREFIXES, collect_config, config_error
from usage.services.smartsheet_api import SmartsheetApi, smartsheet_http
from usage.services.upsert_smartsheet import ReportShapeError

LOCK_KEY = 2112
KST = ZoneInfo("Asia/Seoul")
TOOLS = (CollectRun.Tool.JIRA, CollectRun.Tool.SMARTSHEET)
RECORDED_ERRORS = (ApiCallError, ReportShapeError)
FULL_RETRY_AFTER = timedelta(minutes=30)

logger = logging.getLogger(__name__)


def base_time(tool):
    return (
        CollectRun.objects.filter(tool=tool, status=CollectRun.Status.OK)
        .order_by("-started_at")
        .values_list("started_at", flat=True)
        .first()
    )


def full_done_today(tool, now):
    now_kst = now.astimezone(KST)
    today_start = datetime(now_kst.year, now_kst.month, now_kst.day, tzinfo=KST)
    return CollectRun.objects.filter(
        tool=tool, kind=CollectRun.Kind.FULL, status=CollectRun.Status.OK, started_at__gte=today_start,
    ).exists()


def full_due(tool, now):
    if base_time(tool) is None:
        return True
    daily_at = collect_config().daily_at
    return daily_at is not None and not full_done_today(tool, now) and now.astimezone(KST).time() >= daily_at


def full_backing_off(tool, now):
    recent_failures = CollectRun.objects.filter(
        tool=tool, kind=CollectRun.Kind.FULL, status=CollectRun.Status.FAILED,
        started_at__gt=now - FULL_RETRY_AFTER,
    )
    for prefix in CONFIG_ERROR_PREFIXES:
        recent_failures = recent_failures.exclude(error__startswith=prefix)
    return recent_failures.exists()


def next_kind(tool, now):
    if not full_due(tool, now):
        return CollectRun.Kind.INCREMENTAL
    if not full_backing_off(tool, now):
        return CollectRun.Kind.FULL
    if base_time(tool) is None:
        return None
    return CollectRun.Kind.INCREMENTAL


def try_lock():
    with connection.cursor() as cursor:
        cursor.execute("SELECT pg_try_advisory_lock(%s)", [LOCK_KEY])
        return cursor.fetchone()[0]


def unlock():
    with connection.cursor() as cursor:
        cursor.execute("SELECT pg_advisory_unlock(%s)", [LOCK_KEY])
        if not cursor.fetchone()[0]:
            logger.error("advisory lock %s 를 풀지 못했습니다", LOCK_KEY)


def finish(run, status, api_calls=0, error=None):
    run.status = status
    run.api_calls = api_calls
    run.error = error
    run.finished_at = timezone.now()
    run.save(update_fields=["status", "api_calls", "error", "finished_at"])
    if status == CollectRun.Status.FAILED:
        logger.warning("수집 실패 %s %s: %s", run.tool, run.kind, error)
    return run


def collect(tool, kind, http, config, now):
    if tool == CollectRun.Tool.JIRA:
        api = JiraApi(http)
        if kind == CollectRun.Kind.FULL:
            full_jira.run(api, now)
        else:
            incremental.run_jira(api, base_time(tool), now)
        return None
    api = SmartsheetApi(http)
    if kind == CollectRun.Kind.FULL:
        return full_smartsheet.run(api, now)
    incremental.run_smartsheet(api, config, base_time(tool))
    return None


def record_config_failure(tool, now, error):
    last = CollectRun.objects.filter(tool=tool).order_by("-started_at", "-id").first()
    if last is not None and last.status == CollectRun.Status.FAILED and last.error == error:
        last.finished_at = timezone.now()
        last.save(update_fields=["finished_at"])
        return last
    kind = CollectRun.Kind.FULL if full_due(tool, now) else CollectRun.Kind.INCREMENTAL
    run = CollectRun.objects.create(kind=kind, tool=tool, started_at=now, status=CollectRun.Status.RUNNING)
    return finish(run, CollectRun.Status.FAILED, error=error)


def run_tool(tool, now, config):
    error = config_error(tool)
    if error:
        return record_config_failure(tool, now, error)
    kind = next_kind(tool, now)
    if kind is None:
        return None
    run = CollectRun.objects.create(kind=kind, tool=tool, started_at=now, status=CollectRun.Status.RUNNING)
    http = jira_http(config) if tool == CollectRun.Tool.JIRA else smartsheet_http(config)
    try:
        with transaction.atomic():
            notice = collect(tool, kind, http, config, now)
    except RECORDED_ERRORS as error:
        return finish(run, CollectRun.Status.FAILED, http.calls, str(error))
    except Exception as error:
        logger.exception("수집 %s %s 중 예상 못한 오류", tool, kind)
        return finish(run, CollectRun.Status.FAILED, http.calls, f"예상 못한 오류: {type(error).__name__}")
    return finish(run, CollectRun.Status.OK, http.calls, notice)


def finish_day(runs, now):
    ran_full = {run.tool for run in runs if run.kind == CollectRun.Kind.FULL and run.status == CollectRun.Status.OK}
    to_record = [
        tool for tool in TOOLS
        if full_done_today(tool, now) and (tool in ran_full or not daily_usage.recorded_today(now, tool))
    ]
    if to_record:
        daily_usage.record(now, to_record)
    if ran_full:
        daily_usage.cleanup(now)


def run_once(now):
    if not try_lock():
        return None
    try:
        config = collect_config()
        runs = [run for run in (run_tool(tool, now, config) for tool in TOOLS) if run is not None]
        finish_day(runs, now)
        return runs
    finally:
        unlock()


def loop(interval_sec, sleep=time.sleep):
    while True:
        started = time.monotonic()
        try:
            if run_once(timezone.now()) is None:
                logger.info("다른 회차가 lock 을 쥐고 있어 이번 주기를 건너뜁니다")
        except Exception:
            logger.exception("수집 주기 오류, 다음 주기에 다시 시도합니다")
            connection.close_if_unusable_or_obsolete()
        sleep(max(0.0, interval_sec - (time.monotonic() - started)))
