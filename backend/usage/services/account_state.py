from datetime import date

from usage.models import AccountState, JiraUser

DETAIL_MAX = 200
GROUPS = "groups"
PERMISSION_FIELDS = {
    "jira": ("active", "assignable"),
    "smartsheet": ("admin", "licensed_sheet_creator", "group_admin", "resource_viewer", GROUPS),
}


def jira_states() -> dict[str, dict]:
    rows = JiraUser.objects.filter(account_type="atlassian", is_deleted=False).values_list(
        "account_id", "active", "assignable",
    )
    return {key: {"active": active, "assignable": assignable} for key, active, assignable in rows}


def smartsheet_state(raw: dict, groups: list[int] | None) -> dict:
    state = {
        "status": raw.get("status"),
        "seat_type": raw.get("seatType"),
        "admin": bool(raw.get("admin")),
        "licensed_sheet_creator": bool(raw.get("licensedSheetCreator")),
        "group_admin": bool(raw.get("groupAdmin")),
        "resource_viewer": bool(raw.get("resourceViewer")),
    }
    if groups is not None:
        state[GROUPS] = groups
    return state


def save_states(tool: str, day: date, states: dict[str, dict]) -> None:
    AccountState.objects.filter(tool=tool, day=day).delete()
    AccountState.objects.bulk_create(
        [AccountState(day=day, tool=tool, user_key=key, state=states[key]) for key in sorted(states)]
    )


def previous_states(tool: str, day: date) -> dict[str, dict]:
    previous_day = (
        AccountState.objects.filter(tool=tool, day__lt=day).order_by("-day").values_list("day", flat=True).first()
    )
    if previous_day is None:
        return {}
    return dict(AccountState.objects.filter(tool=tool, day=previous_day).values_list("user_key", "state"))


def shown(value) -> str:
    if isinstance(value, bool):
        return "true" if value else "false"
    return "-" if value is None else str(value)


def group_parts(before: list[int], after: list[int], names: dict[int, str]) -> list[str]:
    added = [f"그룹 추가 {names.get(gid, gid)}" for gid in sorted(set(after) - set(before))]
    dropped = [f"그룹 빠짐 {names.get(gid, gid)}" for gid in sorted(set(before) - set(after))]
    return added + dropped


def permission_detail(tool: str, before: dict, after: dict, names: dict[int, str]) -> str | None:
    parts = []
    for field in PERMISSION_FIELDS[tool]:
        if field not in before or field not in after or before[field] == after[field]:
            continue
        if field == GROUPS:
            parts += group_parts(before[field], after[field], names)
        else:
            parts.append(f"{field}: {shown(before[field])} → {shown(after[field])}")
    if not parts:
        return None
    text = ", ".join(parts)
    return text if len(text) <= DETAIL_MAX else text[: DETAIL_MAX - 1] + "…"


def permission_changes(
    tool: str, before: dict[str, dict], after: dict[str, dict], names: dict[int, str],
) -> dict[str, str]:
    found = {}
    for key in sorted(before.keys() & after.keys()):
        detail = permission_detail(tool, before[key], after[key], names)
        if detail is not None:
            found[key] = detail
    return found
