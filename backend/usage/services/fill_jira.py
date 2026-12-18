import logging
from datetime import date, datetime, timedelta

from django.db import transaction

from usage.models import Activity, CollectRequest, CollectRun, JiraIssue, JiraUser
from usage.services import accounts, activity, interrupted
from usage.services.api_time import kst_day
from usage.services.upsert_jira import save_issue

FILL_RETRY_AFTER = timedelta(minutes=30)

logger = logging.getLogger(__name__)


def updated_by_jql(account_id: str, day: date) -> str:
    text = day.strftime("%Y/%m/%d")
    return f'issue in updatedBy("{account_id}", "{text}", "{text}")'


def target_people() -> list[str]:
    return list(
        JiraUser.objects.filter(account_type="atlassian", active=True, is_deleted=False)
        .order_by("account_id")
        .values_list("account_id", flat=True)
    )


def filled_days(first: date, last: date) -> set[date]:
    return set(
        CollectRun.objects.filter(
            tool=CollectRun.Tool.JIRA, kind=CollectRun.Kind.FILL, status=CollectRun.Status.OK,
            fill_day__gte=first, fill_day__lte=last,
        ).values_list("fill_day", flat=True)
    )


def pending_count(first: date, last: date) -> int:
    if first > last:
        return 0
    return (last - first).days + 1 - len(filled_days(first, last))


def days_to_fill(today: date) -> list[date]:
    first = accounts.history_from(CollectRun.Tool.JIRA)
    last = today - timedelta(days=1)
    if first is None or first > last:
        return []
    filled = filled_days(first, last)
    every_day = (last - timedelta(days=offset) for offset in range((last - first).days + 1))
    return [day for day in every_day if day not in filled]


def next_day(now: datetime) -> date | None:
    days = days_to_fill(kst_day(now))
    return days[0] if days else None


def fill_backing_off(now: datetime) -> bool:
    since = now - FILL_RETRY_AFTER
    last_request = (
        CollectRequest.objects.filter(tool=CollectRun.Tool.JIRA).order_by("-requested_at")
        .values_list("requested_at", flat=True).first()
    )
    if last_request is not None and last_request > since:
        since = last_request
    failures = CollectRun.objects.filter(
        tool=CollectRun.Tool.JIRA, kind=CollectRun.Kind.FILL, status=CollectRun.Status.FAILED,
        started_at__gt=since,
    )
    return interrupted.exclude_from(failures).exists()


def fill_person(api, account_id: str, day: date) -> int:
    found = {int(raw["id"]): raw for raw in api.search_jql(updated_by_jql(account_id, day))}
    with transaction.atomic():
        known = set(JiraIssue.objects.filter(id__in=found).values_list("id", flat=True))
        for issue_id, raw in found.items():
            if issue_id not in known:
                save_issue(raw)
        activity.record([
            Activity(
                tool=Activity.Tool.JIRA, user_key=account_id, item_id=issue_id,
                unit_id=int(raw["fields"]["project"]["id"]), day=day,
            )
            for issue_id, raw in found.items()
        ])
    return len(found)


def run(api, day: date) -> None:
    people = target_people()
    found = sum(fill_person(api, account_id, day) for account_id in people)
    logger.info("updatedBy %s: %d명 %d건", day, len(people), found)
