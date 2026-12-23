from datetime import date

from django.db.models import Min

from usage.models import Activity, JiraProject, SsSheet, SsWorkspace
from usage.services.api_time import kst_day

OTHER_WORKSPACE_ID = "w:other"


def empty_info() -> dict:
    return {"owner": None, "progress": None, "created": None, "first_activity": None}


def first_activity_view(first: date | None, history_from: date | None) -> dict | None:
    if first is None:
        return None
    if history_from is not None and first <= history_from:
        return {"day": history_from.isoformat(), "before_history": True}
    return {"day": first.isoformat(), "before_history": False}


def owner_view(name: str | None, email: str | None) -> dict | None:
    if name is None and email is None:
        return None
    return {"name": name or email or "", "email": email or ""}


def created_view(moment, estimated: bool) -> dict | None:
    if moment is None:
        return None
    return {"day": kst_day(moment).isoformat(), "estimated": estimated}


def progress_view(done: int | None, total: int | None) -> dict | None:
    if done is None or not total:
        return None
    return {"done": done, "total": total}


def first_days(tool: str) -> dict[int, date]:
    return dict(
        Activity.objects.filter(tool=tool).values("unit_id").annotate(first=Min("day")).values_list("unit_id", "first")
    )


def jira_info(history_from: date | None) -> dict[str, dict]:
    firsts = first_days("jira")
    infos = {f"j:{unit_id}": {**empty_info(), "first_activity": first_activity_view(first, history_from)}
             for unit_id, first in firsts.items()}
    projects = JiraProject.objects.values_list(
        "id", "lead__display_name", "lead__email", "done_total", "issue_total", "created_at", "created_estimated",
    )
    for project_id, name, email, done, total, created_at, estimated in projects:
        infos[f"j:{project_id}"] = {
            "owner": owner_view(name, email),
            "progress": progress_view(done, total),
            "created": created_view(created_at, estimated),
            "first_activity": first_activity_view(firsts.get(project_id), history_from),
        }
    return infos


def smartsheet_info(history_from: date | None) -> dict[str, dict]:
    firsts = first_days("smartsheet")
    sheet_workspace = {}
    infos = {f"s:{unit_id}": {**empty_info(), "first_activity": first_activity_view(first, history_from)}
             for unit_id, first in firsts.items()}
    sheets = SsSheet.objects.values_list(
        "id", "workspace_id", "owner__name", "owner_id", "created_at", "done_total", "row_total",
    )
    for sheet_id, workspace_id, name, email, created_at, done, total in sheets:
        sheet_workspace[sheet_id] = workspace_id
        infos[f"s:{sheet_id}"] = {
            "owner": owner_view(name, email),
            "progress": progress_view(done, total),
            "created": created_view(created_at, False),
            "first_activity": first_activity_view(firsts.get(sheet_id), history_from),
        }
    workspace_firsts: dict[str, date] = {}
    for sheet_id, first in firsts.items():
        workspace_id = sheet_workspace.get(sheet_id)
        node_id = OTHER_WORKSPACE_ID if workspace_id is None else f"w:{workspace_id}"
        workspace_firsts[node_id] = min(first, workspace_firsts.get(node_id, first))
    for node_id in [OTHER_WORKSPACE_ID, *(f"w:{ws_id}" for ws_id in SsWorkspace.objects.values_list("id", flat=True))]:
        infos[node_id] = {**empty_info(), "first_activity": first_activity_view(workspace_firsts.get(node_id), history_from)}
    return infos


def unit_infos(tool: str, history_from: date | None) -> dict[str, dict]:
    if tool == "jira":
        return jira_info(history_from)
    return smartsheet_info(history_from)
