from usage.models import (
    AccountDay, Activity, CollectRun, JiraIssue, JiraProject, JiraUser, SsRow, SsSheet, SsUser, SsWorkspace,
)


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
               status_category="indeterminate", status_changed_at=None):
    return JiraIssue.objects.create(
        id=issue_id,
        project=project,
        assignee=assignee,
        reporter=reporter,
        updated_at=updated_at,
        created_at=created_at or updated_at,
        status_category=status_category,
        status_changed_at=status_changed_at,
    )


def make_ss_user(email, name, seat_type="MEMBER", status="ACTIVE", seat_changed_at=None):
    user, _ = SsUser.objects.update_or_create(
        email=email,
        defaults={"name": name, "seat_type": seat_type, "status": status, "seat_changed_at": seat_changed_at},
    )
    return user


def make_workspace(workspace_id, name):
    workspace, _ = SsWorkspace.objects.update_or_create(id=workspace_id, defaults={"name": name})
    return workspace


def make_activity(tool, user_key, day, item_id, unit_id=1):
    return Activity.objects.create(tool=tool, user_key=user_key, day=day, item_id=item_id, unit_id=unit_id)


def make_account_days(tool, days, keys):
    AccountDay.objects.bulk_create(
        [AccountDay(tool=tool, day=day, user_key=key) for day in days for key in keys]
    )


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

