from datetime import date

from django.conf import settings
from django.db.models import F, Q

from usage.models import JiraIssue
from usage.services.api_time import kst_day
from usage.services.people_work import JIRA_STAGES, OTHER_STAGE, person_jira_accounts, stage_of, task_range, ticket_start
from usage.services.period import Period
from usage.services.reclaim import iso_utc

PAGE_SIZE = 50


def stage_filter(stage: str) -> Q:
    named = Q(status_category__in=[category for category, found in JIRA_STAGES.items() if found == stage])
    if stage == OTHER_STAGE:
        return named | ~Q(status_category__in=list(JIRA_STAGES))
    return named


def ticket_url(key: str | None) -> str | None:
    base = settings.JIRA_BASE_URL.rstrip("/")
    if not base or not key:
        return None
    return f"{base}/browse/{key}"


def ticket_view(issue: JiraIssue, today: date) -> dict:
    stage = stage_of(issue.status_category)
    start, real = ticket_start(issue.start_date, issue.created_at)
    return {
        "key": issue.issue_key,
        "url": ticket_url(issue.issue_key),
        "summary": issue.summary,
        "parent_key": issue.parent_key,
        "parent_summary": issue.parent_summary,
        "stage": stage,
        "start_date": start.isoformat(),
        "start_is_created": not real,
        "end_date": issue.due_date.isoformat() if issue.due_date else None,
        "done_date": kst_day(issue.status_changed_at).isoformat() if stage == "done" else None,
        "overdue": stage != "done" and issue.due_date is not None and issue.due_date < today,
        "priority": issue.priority,
        "updated_at": iso_utc(issue.updated_at),
    }


def build(p: Period, person: str, stage: str, unit_id: int | None, page: int) -> dict:
    tasks = task_range(p).filter(project__is_deleted=False)
    assignees = sorted(set(tasks.values_list("assignee_id", flat=True)))
    found = tasks.filter(assignee_id__in=person_jira_accounts(person, assignees)).filter(stage_filter(stage))
    if unit_id is not None:
        found = found.filter(project_id=unit_id)
    start = (page - 1) * PAGE_SIZE
    rows = found.order_by(F("due_date").asc(nulls_last=True), "issue_key", "id")[start:start + PAGE_SIZE]
    return {
        "total": found.count(),
        "page": page,
        "page_size": PAGE_SIZE,
        "tickets": [ticket_view(issue, p.today) for issue in rows],
    }
