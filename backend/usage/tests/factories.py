import json
from datetime import datetime, timezone
from pathlib import Path

from usage.models import CollectRun, JiraIssue, JiraProject, JiraUser, SsRow, SsSheet, SsUser

GOLDEN_INPUT = Path(__file__).resolve().parent / "golden" / "input.json"
NON_SEAT_TYPE = "VIEWER"


def from_ms(ms):
    if ms is None:
        return None
    return datetime.fromtimestamp(ms / 1000, tz=timezone.utc)


def make_jira_user(account_id, name, email=None, account_type="atlassian", active=True, assignable=True):
    user, _ = JiraUser.objects.update_or_create(
        account_id=account_id,
        defaults={
            "display_name": name,
            "email": email or None,
            "account_type": account_type,
            "active": active,
            "assignable": assignable,
        },
    )
    return user


def make_project(key, name=None, total=None, last_issue_update_at=None, project_id=None):
    project = JiraProject.objects.filter(key=key, is_deleted=False).first()
    if project is not None:
        return project
    return JiraProject.objects.create(
        id=project_id if project_id is not None else JiraProject.objects.count() + 1,
        key=key,
        name=key if name is None else name,
        issue_total=total,
        last_issue_update_at=last_issue_update_at,
    )


def make_issue(issue_id, project, updated_at, assignee=None, reporter=None, created_at=None,
               status_category="indeterminate", status_changed_at=None, editors_7d=(), editors_30d=()):
    return JiraIssue.objects.create(
        id=issue_id,
        project=project,
        assignee=assignee,
        reporter=reporter,
        updated_at=updated_at,
        created_at=created_at or updated_at,
        status_category=status_category,
        status_changed_at=status_changed_at,
        editor_account_ids_7d=list(editors_7d),
        editor_account_ids_30d=list(editors_30d),
    )


def make_ss_user(email, name, seat_type="MEMBER", status="ACTIVE"):
    user, _ = SsUser.objects.update_or_create(
        email=email, defaults={"name": name, "seat_type": seat_type, "status": status},
    )
    return user


def make_sheet(name):
    sheet = SsSheet.objects.filter(name=name, is_deleted=False).first()
    if sheet is not None:
        return sheet
    return SsSheet.objects.create(id=SsSheet.objects.count() + 1, name=name)


def make_row(row_id, sheet, modified_at, modifier=None, creator=None, created_at=None, status=None,
             assignees=(), is_risk=False, risk_title=None, risk_status=None, risk_note=None, risk_assignee=None):
    return SsRow.objects.create(
        id=row_id,
        sheet=sheet,
        modifier=modifier,
        creator=creator,
        modified_at=modified_at,
        created_at=created_at,
        status=status,
        assignees=list(assignees),
        is_risk=is_risk,
        risk_title=risk_title,
        risk_status=risk_status,
        risk_note=risk_note,
        risk_assignee=risk_assignee,
    )


def make_run(tool, kind, status, started_at):
    return CollectRun.objects.create(tool=tool, kind=kind, status=status, started_at=started_at)


def golden_input():
    with open(GOLDEN_INPUT, encoding="utf-8") as golden_file:
        return json.load(golden_file)


def golden_account(account):
    existing = JiraUser.objects.filter(account_id=account["id"]).first()
    if existing is not None:
        return existing
    return make_jira_user(
        account["id"], account["name"], account["email"],
        account_type=account["type"], active=account["active"], assignable=False,
    )


def project_for(projects, name):
    if name not in projects:
        projects[name] = make_project(name)
    return projects[name]


def load_golden_jira():
    J_data = golden_input()["J_data"]
    for user in J_data["users"].values():
        make_jira_user(user["id"], user["name"], user["email"])
    projects = {}
    for item in J_data["projects"]:
        projects[item["name"]] = make_project(item["key"], item["name"], item["total"], from_ms(item["last"]))
    editors = {}
    for account_id, lists in J_data["extra"].items():
        for bucket, items in lists.items():
            for item in items:
                entry = editors.setdefault(item["id"], {"p": item["p"], "u": item["u"], "u7": [], "u30": []})
                entry[bucket].append(account_id)
    seen = set()
    for item in J_data["issues"]:
        assignee = golden_account(item["a"]) if item["a"] else None
        reporter = golden_account(item["r"]) if item["r"] else None
        project = project_for(projects, item["p"])
        issue_editors = editors.get(item["id"], {"u7": [], "u30": []})
        make_issue(
            int(item["id"]), project, from_ms(item["u"]), assignee, reporter, from_ms(item["c"]),
            item["sc"], from_ms(item["scd"]), issue_editors["u7"], issue_editors["u30"],
        )
        seen.add(item["id"])
    for issue_id, entry in editors.items():
        if issue_id in seen:
            continue
        project = project_for(projects, entry["p"])
        make_issue(int(issue_id), project, from_ms(entry["u"]), editors_7d=entry["u7"], editors_30d=entry["u30"])


def load_golden_smartsheet():
    S_data = golden_input()["S_data"]
    for seat in S_data["seats"]:
        make_ss_user(seat["email"], seat["name"], "MEMBER", seat["status"])

    def user_for(email):
        if not email:
            return None
        existing = SsUser.objects.filter(email=email).first()
        return existing or make_ss_user(email, email, NON_SEAT_TYPE, None)

    next_id = 1
    for item in S_data["rows"]:
        make_row(
            next_id, make_sheet(item["sh"]), from_ms(item["m"]), user_for(item["mb"]), user_for(item["cb"]),
            from_ms(item["cr"]), item["st"] or None,
        )
        next_id += 1
    for item in S_data["asg"]:
        make_row(next_id, make_sheet(item["sh"]), from_ms(item["m"]), status=item["st"] or None, assignees=item["who"])
        next_id += 1
    for item in S_data["risk"]:
        make_row(
            next_id, make_sheet(item["sh"]), from_ms(item["m"]), status=item["st"] or None, is_risk=True,
            risk_title=item["t"], risk_status=item["ro"], risk_note=item["desc"], risk_assignee=item["as"],
        )
        next_id += 1


def load_golden():
    before = sum(model.objects.count() for model in (JiraUser, JiraProject, JiraIssue, SsUser, SsSheet, SsRow))
    started_at = from_ms(golden_input()["now_ms"])
    load_golden_jira()
    load_golden_smartsheet()
    for tool in (CollectRun.Tool.JIRA, CollectRun.Tool.SMARTSHEET):
        make_run(tool, CollectRun.Kind.FULL, CollectRun.Status.OK, started_at)
    after = sum(model.objects.count() for model in (JiraUser, JiraProject, JiraIssue, SsUser, SsSheet, SsRow))
    return after - before + 2
