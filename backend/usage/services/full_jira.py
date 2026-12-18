import logging
from datetime import timedelta

from django.db.models import Q

from usage.models import JiraIssue, JiraProject, JiraUser
from usage.services import accounts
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


def run(api, now):
    alive_keys = sync_spaces(api)
    assignable_ids = sync_assignable(api, alive_keys)
    reread_thirty_days(api, now)
    mark_gone_people(assignable_ids, now)
    accounts.write_day("jira", kst_day(now))
