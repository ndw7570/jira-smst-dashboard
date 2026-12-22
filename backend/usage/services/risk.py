from datetime import date

from django.conf import settings
from django.db.models import F, Max

from usage.models import JiraIssue, MetricDay, SsRow
from usage.services.api_time import kst_day
from usage.services.tool_summary import JIRA_STATES

SUMMARY_SHOWN = 100


def risk_rows() -> list[dict]:
    rows = SsRow.objects.filter(is_risk=True, is_deleted=False).select_related("sheet").order_by("-modified_at", "id")
    return [
        {
            "t": row.risk_title or "",
            "sh": row.sheet.name,
            "as": row.risk_assignee or "",
            "ro": row.risk_status or "",
            "desc": row.risk_note or "",
            "st": row.status or "",
            "m": kst_day(row.modified_at).isoformat(),
        }
        for row in rows
    ]


def overdue_days(due: date | None, today: date) -> int | None:
    if due is None or due > today:
        return None
    return (today - due).days


def ticket_url(key: str | None) -> str | None:
    base = settings.JIRA_BASE_URL.rstrip("/")
    if not base or not key:
        return None
    return f"{base}/browse/{key}"


def jira_risk_rows(today: date) -> list[dict]:
    issues = (
        JiraIssue.objects.filter(is_risk=True, is_deleted=False).select_related("project", "assignee")
        .order_by(F("due_date").asc(nulls_last=True), "id")
    )
    return [
        {
            "key": issue.issue_key or str(issue.id),
            "project": issue.project.name or issue.project.key,
            "summary": (issue.summary or "")[:SUMMARY_SHOWN],
            "assignee": issue.assignee.display_name if issue.assignee else "",
            "due": issue.due_date.isoformat() if issue.due_date else None,
            "overdue_days": overdue_days(issue.due_date, today),
            "priority": issue.priority,
            "flagged": issue.flagged,
            "status": JIRA_STATES.get(issue.status_category, JIRA_STATES["other"]),
            "updated": kst_day(issue.updated_at).isoformat(),
            "url": ticket_url(issue.issue_key),
        }
        for issue in issues
    ]


def jira_risk_total() -> dict | None:
    day = MetricDay.objects.filter(tool="jira").aggregate(last=Max("day"))["last"]
    if day is None:
        return None
    values = dict(MetricDay.objects.filter(tool="jira", day=day).values_list("name", "value"))
    return {"overdue_open": values.get("overdue_open"), "open_total": values.get("open_total"), "day": day.isoformat()}
