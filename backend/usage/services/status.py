from datetime import datetime, timedelta, timezone

from usage.models import CollectRun
from usage.services.settings_view import site_labels as configured_site_labels
from usage.services.api_time import to_ms

KST = timezone(timedelta(hours=9))
STALE_AFTER = timedelta(seconds=300)
NO_RUN_MESSAGE = "아직 수집 전입니다"
TOOL_NAMES = {CollectRun.Tool.JIRA: "Jira", CollectRun.Tool.SMARTSHEET: "Smartsheet"}
ERROR_MAX_LENGTH = 200
FILL_ERROR_UNKNOWN = "사유 없음"


def latest(tool, **filters):
    runs = CollectRun.objects.filter(tool=tool, **filters).exclude(kind=CollectRun.Kind.FILL)
    return runs.order_by("-started_at", "-id").first()


def one_line(error):
    if not error:
        return None
    lines = error.strip().splitlines()
    return lines[0][:ERROR_MAX_LENGTH] if lines else None


def run_view(run):
    if run is None:
        return None
    return {
        "kind": run.kind,
        "status": run.status,
        "started_at": to_ms(run.started_at),
        "finished_at": to_ms(run.finished_at),
        "error": one_line(run.error),
    }


def fill_error(tool):
    if tool != CollectRun.Tool.JIRA:
        return None
    last = CollectRun.objects.filter(tool=tool, kind=CollectRun.Kind.FILL).order_by("-started_at", "-id").first()
    if last is None or last.status != CollectRun.Status.FAILED:
        return None
    return {"error": one_line(last.error) or FILL_ERROR_UNKNOWN, "at": to_ms(last.started_at)}


def stale_message(tool, succeeded_at):
    clock = succeeded_at.astimezone(KST).strftime("%H:%M")
    return f"{TOOL_NAMES[tool]} 갱신 지연: 마지막 성공 {clock}(KST)"


def tool_state(tool: str, now: datetime) -> dict:
    last_ok = latest(tool, status=CollectRun.Status.OK)
    last_run = latest(tool)
    filling = fill_error(tool)
    if last_ok is None:
        return {
            "at": None, "error": NO_RUN_MESSAGE, "stale": None, "last_run": run_view(last_run), "fill_error": filling,
        }
    last_finished = latest(tool, status__in=[CollectRun.Status.OK, CollectRun.Status.FAILED])
    failed_last = last_finished.status == CollectRun.Status.FAILED
    old = now - last_ok.started_at > STALE_AFTER
    stale = stale_message(tool, last_ok.started_at) if failed_last or old else None
    return {
        "at": to_ms(last_ok.started_at), "error": None, "stale": stale, "last_run": run_view(last_run),
        "fill_error": filling,
    }


def site_labels():
    return configured_site_labels()
