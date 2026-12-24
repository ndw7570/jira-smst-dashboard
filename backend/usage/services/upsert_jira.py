from datetime import date

from usage.models import JiraIssue, JiraProject, JiraUser
from usage.services.api_time import parse_optional_time, parse_time
from usage.services.jira_api import flagged_field, start_field

SUMMARY_MAX = 255
PRIORITY_MAX = 20
DAY_LENGTH = 10


def lower_or_none(email):
    if not email:
        return None
    return email.lower()


def save_person(raw_user):
    account_id = raw_user["accountId"]
    values = {
        "display_name": raw_user["displayName"],
        "email": lower_or_none(raw_user.get("emailAddress")),
        "account_type": raw_user["accountType"],
        "active": raw_user["active"],
        "is_deleted": False,
    }
    current = JiraUser.objects.filter(account_id=account_id).values(*values).first()
    if current is None:
        JiraUser.objects.create(account_id=account_id, **values)
    elif current != values:
        JiraUser.objects.filter(account_id=account_id).update(**values)


def ensure_project(raw_project):
    project_id = int(raw_project["id"])
    is_deleted = JiraProject.objects.filter(id=project_id).values_list("is_deleted", flat=True).first()
    if is_deleted is None:
        JiraProject.objects.create(id=project_id, key=raw_project["key"], name=raw_project["name"])
    elif is_deleted:
        JiraProject.objects.filter(id=project_id).update(is_deleted=False)


def person_id(raw_user):
    if not raw_user:
        return None
    save_person(raw_user)
    return raw_user["accountId"]


def optional_day(text):
    return None if not text else date.fromisoformat(text)


def priority_name(raw_priority):
    if not raw_priority:
        return None
    return raw_priority["name"][:PRIORITY_MAX]


def start_day(fields):
    name = start_field()
    value = fields.get(name) if name else None
    if not value:
        return None
    if not isinstance(value, str):
        raise ValueError(f"{name} 값이 날짜 문자열이 아닙니다")
    return date.fromisoformat(value[:DAY_LENGTH])


def parent_values(raw_parent):
    if not raw_parent:
        return None, None
    summary = (raw_parent.get("fields") or {}).get("summary") or ""
    return raw_parent["key"], summary[:SUMMARY_MAX] or None


def save_issue(raw):
    fields = raw["fields"]
    start = start_day(fields)
    parent_key, parent_summary = parent_values(fields.get("parent"))
    ensure_project(fields["project"])
    values = {
        "project_id": int(fields["project"]["id"]),
        "assignee_id": person_id(fields.get("assignee")),
        "reporter_id": person_id(fields.get("reporter")),
        "updated_at": parse_time(fields["updated"]),
        "created_at": parse_time(fields["created"]),
        "status_category": fields["status"]["statusCategory"]["key"],
        "status_changed_at": parse_optional_time(fields.get("statuscategorychangedate")),
        "issue_key": raw.get("key"),
        "summary": (fields.get("summary") or "")[:SUMMARY_MAX] or None,
        "due_date": optional_day(fields.get("duedate")),
        "priority": priority_name(fields.get("priority")),
        "flagged": bool(fields.get(flagged_field())),
        "is_subtask": bool(fields["issuetype"]["subtask"]),
        "start_date": start,
        "parent_key": parent_key,
        "parent_summary": parent_summary,
        "is_deleted": False,
    }
    issue_id = int(raw["id"])
    current = JiraIssue.objects.filter(id=issue_id).values(*values).first()
    if current is None:
        JiraIssue.objects.create(id=issue_id, **values)
        return True
    changed = {key: value for key, value in values.items() if current[key] != value}
    if not changed:
        return False
    JiraIssue.objects.filter(id=issue_id).update(**changed)
    return True
