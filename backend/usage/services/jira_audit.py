import logging
import re
from datetime import UTC, timedelta

from django.db.models import Max, Q

from usage.models import AccountEvent, JiraAudit, JiraProject
from usage.services.api_time import kst_day, parse_time
from usage.services.http import ApiCallError

PERMISSION_SUMMARIES = ("Project roles changed", "User added to group", "User removed from group", "User updated")
USER_UPDATED = "User updated"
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


def since_text():
    last = JiraAudit.objects.aggregate(last=Max("created"))["last"]
    if last is None:
        return None
    return (last + timedelta(seconds=1)).astimezone(UTC).strftime("%Y-%m-%dT%H:%M:%S.000+0000")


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


def detail_of(row, others):
    if row.object_type != "USER" and row.object_name:
        return cut(f"{row.summary} {row.object_name}", DETAIL_MAX)
    names = [item.get("name") for item in others if item.get("name")]
    return cut(" ".join([row.summary, *names]), DETAIL_MAX)


def record_event(row):
    if row.summary not in PERMISSION_SUMMARIES:
        return
    if row.summary == USER_UPDATED and name_or_email_only(row):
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
        raws = list(api.audit_records(since_text()))
    except ApiCallError as error:
        logger.error("Jira 감사 로그를 받지 못했습니다: %s", error)
        return f"{FAILED}: {error}"
    known = set(JiraAudit.objects.filter(id__in=[int(raw["id"]) for raw in raws]).values_list("id", flat=True))
    rows = sorted((to_row(raw) for raw in raws if int(raw["id"]) not in known), key=lambda row: (row.created, row.id))
    JiraAudit.objects.bulk_create(rows)
    for row in rows:
        record_event(row)
    apply_project_created()
    return None
