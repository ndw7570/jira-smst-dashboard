from datetime import datetime, timezone

from usage.models import CollectRun, JiraIssue, JiraProject, JiraUser, SsRow, SsUser

DAY_MS = 86_400_000
SEAT_TYPES = ("MEMBER", "PROVISIONAL_MEMBER")


def to_ms(moment):
    if moment is None:
        return None
    return int(moment.timestamp() * 1000)


def cutoff(now_ms, days):
    return datetime.fromtimestamp((now_ms - days * DAY_MS) / 1000, tz=timezone.utc)


def space_name(project):
    return project.name or project.key


def account_view(user):
    if user is None:
        return None
    return {
        "id": user.account_id,
        "name": user.display_name,
        "email": user.email or "",
        "type": user.account_type or "",
        "active": user.active,
    }


def tools_with_success():
    return set(CollectRun.objects.filter(status=CollectRun.Status.OK).values_list("tool", flat=True).distinct())


def load_jira(now_ms):
    t30 = cutoff(now_ms, 30)
    users = JiraUser.objects.filter(
        assignable=True, account_type="atlassian", active=True, is_deleted=False,
    ).order_by("display_name", "account_id")
    issues = (
        JiraIssue.objects.filter(updated_at__gte=t30, is_deleted=False)
        .select_related("project", "assignee", "reporter")
        .order_by("id")
    )
    editor_issues = (
        JiraIssue.objects.filter(is_deleted=False)
        .exclude(editor_account_ids_7d=[], editor_account_ids_30d=[])
        .select_related("project")
        .order_by("-updated_at", "id")
    )
    projects = JiraProject.objects.filter(is_deleted=False).order_by("key")

    extra = {}
    for issue in editor_issues:
        entry = {"id": str(issue.id), "p": space_name(issue.project), "u": to_ms(issue.updated_at)}
        for account_id in issue.editor_account_ids_7d:
            extra.setdefault(account_id, {"u7": [], "u30": []})["u7"].append(entry)
        for account_id in issue.editor_account_ids_30d:
            extra.setdefault(account_id, {"u7": [], "u30": []})["u30"].append(entry)

    return {
        "users": {
            user.account_id: {"id": user.account_id, "name": user.display_name, "email": user.email or ""}
            for user in users
        },
        "issues": [
            {
                "id": str(issue.id),
                "p": space_name(issue.project),
                "a": account_view(issue.assignee),
                "r": account_view(issue.reporter),
                "u": to_ms(issue.updated_at),
                "c": to_ms(issue.created_at),
                "sc": issue.status_category,
                "scd": to_ms(issue.status_changed_at),
            }
            for issue in issues
        ],
        "extra": extra,
        "projects": [
            {
                "key": project.key,
                "name": project.name,
                "total": project.issue_total,
                "last": to_ms(project.last_issue_update_at),
            }
            for project in projects
        ],
        "assignFail": 0,
        "partial": 0,
    }


def load_smartsheet(now_ms):
    t30 = cutoff(now_ms, 30)
    alive_users = list(SsUser.objects.filter(is_deleted=False).order_by("email"))
    seats = [user for user in alive_users if user.seat_type in SEAT_TYPES]
    if not any(user.seat_type for user in alive_users):
        seats = alive_users
    rows = list(
        SsRow.objects.filter(is_deleted=False).select_related("sheet").order_by("-modified_at", "id")
    )
    sheet_rows = [
        row for row in rows if row.modified_at >= t30 and row.modifier_id
    ]
    return {
        "seats": [
            {
                "email": user.email,
                "name": user.name,
                "status": user.status,
                "lastPaidActivity": None,
                "components": None,
            }
            for user in seats
        ],
        "names": {user.email: user.name for user in alive_users},
        "rows": [
            {
                "sh": row.sheet.name,
                "mb": row.modifier_id,
                "m": to_ms(row.modified_at),
                "cr": to_ms(row.created_at),
                "st": row.status or "",
                "cb": row.creator_id or "",
            }
            for row in sheet_rows
        ],
        "asg": [
            {"sh": row.sheet.name, "who": row.assignees, "st": row.status or "", "m": to_ms(row.modified_at)}
            for row in rows
            if row.assignees
        ],
        "risk": [
            {
                "t": row.risk_title or "",
                "sh": row.sheet.name,
                "as": row.risk_assignee or "",
                "ro": row.risk_status or "",
                "desc": row.risk_note or "",
                "st": row.status or "",
                "m": to_ms(row.modified_at),
            }
            for row in rows
            if row.is_risk
        ],
        "asgDone": True,
        "asgError": None,
        "riskError": None,
        "partial": 0,
    }


def load_inputs(now_ms):
    succeeded = tools_with_success()
    jira = load_jira(now_ms) if CollectRun.Tool.JIRA in succeeded else None
    smartsheet = load_smartsheet(now_ms) if CollectRun.Tool.SMARTSHEET in succeeded else None
    return jira, smartsheet
