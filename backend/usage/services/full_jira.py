import logging
from datetime import date, timedelta

from django.conf import settings
from django.db import transaction
from django.db.models import Q

from usage.models import Activity, CollectRun, JiraIssue, JiraProject, JiraUser
from usage.services import accounts, activity
from usage.services.api_time import kst_day, parse_optional_time
from usage.services.upsert_jira import save_issue, save_person

THIRTY_DAYS_JQL = "updated >= -30d ORDER BY key ASC"
DISAPPEAR_MARGIN = timedelta(hours=1)

logger = logging.getLogger(__name__)


def sync_spaces(api):
    spaces = list(api.projects())
    JiraProject.objects.exclude(is_deleted=True).update(is_deleted=True)
    alive_keys = []
    for space in spaces:
        insight = space.get("insight") or {}
        is_deleted = bool(space.get("archived") or space.get("deleted"))
        JiraProject.objects.update_or_create(
            id=int(space["id"]),
            defaults={
                "key": space["key"],
                "name": space["name"],
                "issue_total": insight.get("totalIssueCount"),
                "last_issue_update_at": parse_optional_time(insight.get("lastIssueUpdateTime")),
                "is_deleted": is_deleted,
            },
        )
        if not is_deleted:
            alive_keys.append(space["key"])
    return alive_keys


def sync_assignable(api, project_keys):
    union = {}
    for key in project_keys:
        for raw_user in api.assignable(key):
            union[raw_user["accountId"]] = raw_user
    for raw_user in union.values():
        save_person(raw_user)
    JiraUser.objects.filter(account_id__in=union).exclude(assignable=True).update(assignable=True)
    JiraUser.objects.exclude(account_id__in=union).exclude(assignable=False).update(assignable=False)
    return set(union)


def reread_thirty_days(api, now):
    logger.info("전체 수집: 30일 작업 대략 %s건", api.approximate_count(THIRTY_DAYS_JQL))
    seen = set()
    for raw in api.search_jql(THIRTY_DAYS_JQL):
        save_issue(raw)
        seen.add(int(raw["id"]))
    JiraIssue.objects.filter(
        is_deleted=False, updated_at__gte=now - timedelta(days=30) + DISAPPEAR_MARGIN,
    ).exclude(id__in=seen).update(is_deleted=True)


def mark_gone_people(assignable_ids, now):
    recent = JiraIssue.objects.filter(is_deleted=False, updated_at__gte=now - timedelta(days=30))
    JiraUser.objects.filter(active=False, is_deleted=False).exclude(account_id__in=assignable_ids).exclude(
        Q(account_id__in=recent.filter(assignee__isnull=False).values("assignee_id"))
        | Q(account_id__in=recent.filter(reporter__isnull=False).values("reporter_id"))
    ).update(is_deleted=True)


def updated_by_jql(account_id: str, day: date) -> str:
    text = day.strftime("%Y/%m/%d")
    return f'issue in updatedBy("{account_id}", "{text}", "{text}")'


def fill_dates(today: date) -> list[date]:
    earliest = today - timedelta(days=settings.ACTIVITY_BACKFILL_DAYS)
    last_ok = (
        CollectRun.objects.filter(tool=CollectRun.Tool.JIRA, kind=CollectRun.Kind.FULL, status=CollectRun.Status.OK)
        .order_by("-started_at")
        .values_list("started_at", flat=True)
        .first()
    )
    first = earliest if last_ok is None else max(kst_day(last_ok), earliest)
    return [first + timedelta(days=offset) for offset in range((today - first).days)]


def target_people():
    return list(
        JiraUser.objects.filter(account_type="atlassian", active=True, is_deleted=False)
        .order_by("account_id")
        .values_list("account_id", flat=True)
    )


def fill_day(api, day, people):
    found = {}
    rows = []
    for account_id in people:
        for raw in api.search_jql(updated_by_jql(account_id, day)):
            issue_id = int(raw["id"])
            found[issue_id] = raw
            rows.append(Activity(
                tool=Activity.Tool.JIRA, user_key=account_id, item_id=issue_id,
                unit_id=int(raw["fields"]["project"]["id"]), day=day,
            ))
    known = set(JiraIssue.objects.filter(id__in=found).values_list("id", flat=True))
    for issue_id, raw in found.items():
        if issue_id not in known:
            save_issue(raw)
    activity.record(rows)
    logger.info("updatedBy %s: %d명 %d건", day, len(people), len(rows))


def run(api, now):
    today = kst_day(now)
    with transaction.atomic():
        alive_keys = sync_spaces(api)
        assignable_ids = sync_assignable(api, alive_keys)
        reread_thirty_days(api, now)
        mark_gone_people(assignable_ids, now)
        accounts.write_day("jira", today)
    people = target_people()
    for day in fill_dates(today):
        with transaction.atomic():
            fill_day(api, day, people)
