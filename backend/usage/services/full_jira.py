import logging
from collections import defaultdict
from datetime import timedelta

from django.db.models import Q

from usage.models import JiraIssue, JiraProject, JiraUser
from usage.services.api_time import parse_optional_time, parse_time
from usage.services.upsert_jira import save_issue, save_person

THIRTY_DAYS_JQL = "updated >= -30d ORDER BY key ASC"
DISAPPEAR_MARGIN = timedelta(hours=1)

logger = logging.getLogger(__name__)


def updated_by_jql(account_id, days):
    return f'issue in updatedBy("{account_id}", "-{days}d")'


def sync_spaces(api):
    spaces = list(api.projects())
    JiraProject.objects.exclude(id__in=[int(space["id"]) for space in spaces]).update(is_deleted=True)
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


def active_people(since):
    issues = JiraIssue.objects.filter(is_deleted=False, updated_at__gte=since)
    people = set(issues.values_list("assignee_id", flat=True)) | set(issues.values_list("reporter_id", flat=True))
    people.discard(None)
    return people


def search_updated_by(api, account_id, days):
    found = list(api.search_jql(updated_by_jql(account_id, days)))
    for raw in found:
        if not JiraIssue.objects.filter(id=int(raw["id"])).exists():
            save_issue(raw)
    return found


def clear_editors():
    JiraIssue.objects.exclude(editor_account_ids_7d=[], editor_account_ids_30d=[]).update(
        editor_account_ids_7d=[], editor_account_ids_30d=[],
    )


def fill_editors(api, now):
    week_ago = now - timedelta(days=7)
    active_7d = active_people(week_ago)
    active_30d = active_people(now - timedelta(days=30))
    targets = (
        JiraUser.objects.filter(assignable=True, account_type="atlassian", active=True)
        .exclude(account_id__in=active_7d)
        .order_by("account_id")
        .values_list("account_id", flat=True)
    )
    editors_7d = defaultdict(set)
    editors_30d = defaultdict(set)
    for account_id in targets:
        if account_id in active_30d:
            week = search_updated_by(api, account_id, 7)
        else:
            month = search_updated_by(api, account_id, 30)
            for raw in month:
                editors_30d[int(raw["id"])].add(account_id)
            recent = any(parse_time(raw["fields"]["updated"]) >= week_ago for raw in month)
            week = search_updated_by(api, account_id, 7) if recent else []
        for raw in week:
            editors_7d[int(raw["id"])].add(account_id)
    for issue_id in editors_7d.keys() | editors_30d.keys():
        JiraIssue.objects.filter(id=issue_id).update(
            editor_account_ids_7d=sorted(editors_7d[issue_id]),
            editor_account_ids_30d=sorted(editors_30d[issue_id]),
        )


def mark_gone_people(assignable_ids, now):
    recent = JiraIssue.objects.filter(is_deleted=False, updated_at__gte=now - timedelta(days=30))
    JiraUser.objects.filter(active=False, is_deleted=False).exclude(account_id__in=assignable_ids).exclude(
        Q(account_id__in=recent.filter(assignee__isnull=False).values("assignee_id"))
        | Q(account_id__in=recent.filter(reporter__isnull=False).values("reporter_id"))
    ).update(is_deleted=True)


def run(api, now):
    clear_editors()
    alive_keys = sync_spaces(api)
    assignable_ids = sync_assignable(api, alive_keys)
    reread_thirty_days(api, now)
    fill_editors(api, now)
    mark_gone_people(assignable_ids, now)
