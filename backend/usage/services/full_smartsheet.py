from datetime import timedelta

from usage.models import SsRow, SsUser
from usage.services import incremental
from usage.services.api_time import parse_optional_time
from usage.services.http import ApiCallError
from usage.services.settings_view import collect_config
from usage.services.upsert_smartsheet import ensure_ss_user

USERS_FALLBACK = "users 권한 없음, 대체 사용"


def sync_plan_users(api, plan_id):
    try:
        listed = list(api.plan_users(plan_id))
    except ApiCallError as error:
        if error.status == 403:
            return None
        raise
    emails = set()
    for raw in listed:
        email = raw["email"].lower()
        SsUser.objects.update_or_create(
            email=email,
            defaults={
                "name": raw.get("name") or email,
                "seat_type": raw.get("seatType"),
                "status": raw.get("status"),
                "last_login_at": parse_optional_time(raw.get("lastLogin")),
                "is_deleted": False,
            },
        )
        emails.add(email)
    return emails


def sync_share_names(api, workspace_ids):
    for workspace_id in workspace_ids:
        for item in api.workspace_shares(workspace_id):
            if item.get("type") != "USER":
                continue
            email = item["email"].lower()
            if item.get("name"):
                SsUser.objects.update_or_create(email=email, defaults={"name": item["name"]})
            else:
                ensure_ss_user(email, None)


def recent_people(now):
    recent = SsRow.objects.filter(is_deleted=False, modified_at__gte=now - timedelta(days=30))
    people = set(recent.values_list("modifier_id", flat=True)) | set(recent.values_list("creator_id", flat=True))
    for assignees in recent.exclude(assignees=[]).values_list("assignees", flat=True):
        people.update(person["email"] for person in assignees)
    people.discard(None)
    people.discard("")
    return people


def mark_gone_people(listed, now):
    keep = listed | recent_people(now)
    SsUser.objects.filter(is_deleted=True, email__in=keep).update(is_deleted=False)
    SsUser.objects.filter(is_deleted=False).exclude(email__in=keep).update(is_deleted=True)


def run(api, now):
    config = collect_config()
    listed = sync_plan_users(api, config.ss_plan_id)
    sync_share_names(api, config.ss_workspaces)
    incremental.apply_reports(api, config, None, now)
    if listed is None:
        return USERS_FALLBACK
    mark_gone_people(listed, now)
    return None
