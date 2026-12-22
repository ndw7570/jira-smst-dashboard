import logging
import re
from django.db.models import Max, Q

from usage.models import AccountEvent, JiraAudit, JiraProject
from usage.services.api_time import kst_day, parse_time
from usage.services.http import ApiCallError

PERMISSION_SUMMARIES = ("User added to group", "User removed from group", "User updated")
USER_UPDATED = "User updated"
ACTIVE_FIELD = "active / inactive"
STATUS_REASON = {"inactive": AccountEvent.Reason.INACTIVE, "active": AccountEvent.Reason.REACTIVATED}
PROJECT_CREATED = "Project created"
NAME_EMAIL_FIELDS = {"name", "full name", "fullname", "display name", "displayname", "email", "email address"}
SECRET_FIELD = re.compile(r"password|token|secret|credential", re.IGNORECASE)
FAILED = "감사 로그 받기 실패"
DETAIL_MAX = 200
CATEGORY_MAX = 60
SUMMARY_MAX = 200
KIND = AccountEvent.Kind
REASON = AccountEvent.Reason
SOURCE = AccountEvent.Source

logger = logging.getLogger(__name__)


def cut(text, size):
    if text is None:
        return None
    text = str(text)
    return text if len(text) <= size else text[: size - 1] + "…"


def new_records(api):
    last = JiraAudit.objects.aggregate(last=Max("created"))["last"]
    found = []
    for raw in api.audit_records():
        if last is not None and (
            parse_time(raw["created"]) <= last or JiraAudit.objects.filter(id=int(raw["id"])).exists()
        ):
            break
        found.append(raw)
    return found


def scrub(changed):
    if not changed:
        return changed
    return [
        {**value, "changedFrom": None, "changedTo": None} if SECRET_FIELD.search(value.get("fieldName") or "") else value
        for value in changed
    ]


def to_row(raw):
    item = raw.get("objectItem") or {}
    return JiraAudit(
        id=int(raw["id"]),
        created=parse_time(raw["created"]),
        category=cut(raw.get("category") or "", CATEGORY_MAX),
        summary=cut(raw.get("summary") or "", SUMMARY_MAX),
        author_key=raw.get("authorAccountId") or raw.get("authorKey"),
        remote_address=cut(raw.get("remoteAddress"), 45),
        object_type=cut(item.get("typeName"), 40),
        object_name=cut(item.get("name"), 255),
        object_id=cut(item.get("id"), 100),
        items=raw.get("associatedItems"),
        changed=scrub(raw.get("changedValues")),
    )


def target_user(row):
    items = row.items or []
    others = [item for item in items if item.get("typeName") != "USER"]
    for item in items:
        if item.get("typeName") == "USER" and item.get("id"):
            return item["id"], others
    if row.object_type == "USER" and row.object_id:
        return row.object_id, others
    return None, []


def name_or_email_only(row):
    fields = {(value.get("fieldName") or "").strip().lower() for value in row.changed or []}
    return fields <= NAME_EMAIL_FIELDS


def status_change(row):
    for value in row.changed or []:
        if (value.get("fieldName") or "").strip().lower() == ACTIVE_FIELD:
            return STATUS_REASON.get((value.get("changedTo") or "").strip().lower())
    return None


def is_status_update(row):
    return row.summary == USER_UPDATED and any(
        (value.get("fieldName") or "").strip().lower() == ACTIVE_FIELD for value in row.changed or []
    )


def detail_of(row, others):
    if row.object_type != "USER" and row.object_name:
        return cut(f"{row.summary} {row.object_name}", DETAIL_MAX)
    names = [item.get("name") for item in others if item.get("name")]
    return cut(" ".join([row.summary, *names]), DETAIL_MAX)


def record_event(row):
    if row.summary not in PERMISSION_SUMMARIES:
        return
    if row.summary == USER_UPDATED and (name_or_email_only(row) or is_status_update(row)):
        return
    user_key, others = target_user(row)
    if user_key is None:
        return
    day = kst_day(row.created)
    existing = AccountEvent.objects.filter(day=day, tool="jira", user_key=user_key).first()
    if existing is not None:
        if existing.source == SOURCE.AUDIT or existing.reason != REASON.PERMISSION:
            return
        existing.delete()
    AccountEvent.objects.create(
        day=day, tool="jira", user_key=user_key, kind=KIND.CHANGED, prev_day=day, reason=REASON.PERMISSION,
        changed_at=row.created, detail=detail_of(row, others), source=SOURCE.AUDIT, actor_key=row.author_key,
    )


def fill_status_times():
    events = AccountEvent.objects.filter(
        tool="jira", kind=KIND.CHANGED, reason__in=list(STATUS_REASON.values()), source=SOURCE.SNAPSHOT,
    )
    for event in events:
        candidates = JiraAudit.objects.filter(
            summary=USER_UPDATED, object_type="USER", object_id=event.user_key,
        ).order_by("-created")
        for row in candidates:
            if status_change(row) == event.reason and event.prev_day < kst_day(row.created) <= event.day:
                event.changed_at = row.created
                event.actor_key = row.author_key
                event.source = SOURCE.AUDIT
                event.save(update_fields=["changed_at", "actor_key", "source"])
                break


def apply_project_created():
    for project_id, created in (
        JiraAudit.objects.filter(summary=PROJECT_CREATED, object_type="PROJECT")
        .order_by("created").values_list("object_id", "created")
    ):
        if not (project_id or "").isdigit():
            logger.error("감사 로그 Project created 의 프로젝트 id 가 숫자가 아닙니다: %s", project_id)
            continue
        JiraProject.objects.filter(id=int(project_id)).filter(
            Q(created_at__isnull=True) | Q(created_estimated=True)
        ).update(created_at=created, created_estimated=False)


def collect(api):
    try:
        raws = new_records(api)
    except ApiCallError as error:
        logger.error("Jira 감사 로그를 받지 못했습니다: %s", error)
        return f"{FAILED}: {error}"
    rows = sorted((to_row(raw) for raw in raws), key=lambda row: (row.created, row.id))
    JiraAudit.objects.bulk_create(rows, ignore_conflicts=True)
    for row in rows:
        record_event(row)
    fill_status_times()
    apply_project_created()
    return None
