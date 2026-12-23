import logging
import time
from datetime import timedelta

from django.conf import settings
from django.db import transaction
from django.db.models import Min, Q

from usage.models import JiraIssue, JiraProject, JiraUser, MetricDay
from usage.services import accounts, jira_audit
from usage.services.api_time import kst_day, parse_optional_time
from usage.services.http import ApiCallError
from usage.services.upsert_jira import save_issue, save_person

THIRTY_DAYS_JQL = "updated >= -30d ORDER BY key ASC"
RISK_JQL = (
    "statusCategory != Done AND ((duedate < now() AND priority in (Highest, High)) OR flagged is not EMPTY)"
)
OPEN_JQL = "statusCategory != Done"
OVERDUE_OPEN_JQL = "duedate < now() AND statusCategory != Done"
NO_SUBTASKS = "issuetype not in subTaskIssueTypes()"
ONLY_SUBTASKS = "issuetype in subTaskIssueTypes()"
ASSIGNED_FAILED = "담당 티켓 채우기 실패"
SOFTWARE_ROLE = "jira-software"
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


def mark_risk(api):
    found = set()
    for raw in api.search_jql(RISK_JQL):
        save_issue(raw)
        found.add(int(raw["id"]))
    JiraIssue.objects.filter(id__in=found).exclude(is_risk=True).update(is_risk=True)
    JiraIssue.objects.filter(is_risk=True).exclude(id__in=found).update(is_risk=False)


def assigned_jql(issue_types):
    window = f"(statusCategory != Done OR statusCategoryChangedDate >= -{settings.DASHBOARD_MAX_DAYS}d)"
    return f"assignee is not EMPTY AND {issue_types} AND {window}"


def done_without_change_time():
    return JiraIssue.objects.filter(
        status_category="done", status_changed_at__isnull=True, is_subtask=False, is_deleted=False,
        assignee__isnull=False,
    ).count()


def fill_assigned(api):
    started = time.monotonic()
    try:
        with transaction.atomic():
            assigned = 0
            for raw in api.search_jql(assigned_jql(NO_SUBTASKS)):
                save_issue(raw)
                assigned += 1
            subtask_ids = {int(raw["id"]) for raw in api.search_ids(assigned_jql(ONLY_SUBTASKS))}
            JiraIssue.objects.filter(id__in=subtask_ids).exclude(is_subtask=True).update(is_subtask=True)
    except ApiCallError as error:
        logger.error("%s: %s", ASSIGNED_FAILED, error)
        return f"{ASSIGNED_FAILED}: {error}"
    logger.info(
        "담당 티켓 채우기: 담당 티켓 %s건, 하위 작업 %s건, 완료 시각 없는 완료 %s건, %.1f초",
        assigned, len(subtask_ids), done_without_change_time(), time.monotonic() - started,
    )
    return None


def lead_id(raw_lead):
    if not raw_lead:
        return None
    account_id = raw_lead["accountId"]
    if not JiraUser.objects.filter(account_id=account_id).exists():
        JiraUser.objects.create(
            account_id=account_id,
            display_name=raw_lead.get("displayName") or account_id,
            account_type=raw_lead.get("accountType") or "unknown",
            active=bool(raw_lead.get("active")),
            is_deleted=True,
        )
    return account_id


def first_ticket_times():
    return dict(
        JiraIssue.objects.values("project_id").annotate(first=Min("created_at")).values_list("project_id", "first")
    )


def sync_project_info(api):
    first_tickets = first_ticket_times()
    for project in JiraProject.objects.filter(is_deleted=False).order_by("id"):
        project.lead_id = lead_id(api.project_lead(project.id))
        project.issue_total = api.approximate_count(f"project = {project.id} AND {NO_SUBTASKS}")
        project.done_total = api.approximate_count(f"project = {project.id} AND {NO_SUBTASKS} AND statusCategory = Done")
        first = first_tickets.get(project.id)
        if first is not None and (project.created_at is None or project.created_estimated):
            project.created_at = first if project.created_at is None else min(project.created_at, first)
            project.created_estimated = True
        project.save(update_fields=["lead", "issue_total", "done_total", "created_at", "created_estimated"])


def save_metric(day, name, value):
    MetricDay.objects.update_or_create(day=day, tool="jira", name=name, defaults={"value": value})


def sync_metrics(api, now):
    day = kst_day(now)
    save_metric(day, "open_total", api.approximate_count(OPEN_JQL))
    save_metric(day, "overdue_open", api.approximate_count(OVERDUE_OPEN_JQL))
    role = next((role for role in api.application_roles() if role.get("key") == SOFTWARE_ROLE), None)
    if role is None:
        logger.error("applicationrole 에 %s 가 없어 산 계정 수를 저장하지 않습니다", SOFTWARE_ROLE)
        return
    save_metric(day, "seats_bought", role["numberOfSeats"])
    save_metric(day, "seats_remaining", role["remainingSeats"])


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
    mark_risk(api)
    fill_notice = fill_assigned(api) if settings.PEOPLE_WORK_ENABLED else None
    sync_project_info(api)
    mark_gone_people(assignable_ids, now)
    sync_metrics(api, now)
    accounts.write_day("jira", now)
    notices = [fill_notice, jira_audit.collect(api)]
    return "; ".join(notice for notice in notices if notice) or None
