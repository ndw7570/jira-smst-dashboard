from collections import Counter, defaultdict
from dataclasses import dataclass, field
from datetime import date, timedelta
from decimal import ROUND_HALF_UP, Decimal

from django.db.models import Max

from usage.models import Activity, JiraIssue, JiraProject, SsRow, SsSheet, SsWorkspace
from usage.services import accounts, fill_jira, project_info
from usage.services.judge import ss_cat
from usage.services.period import Period

BEFORE_SAVED_NOTE = "계정 목록 저장 전 기간 · 현재 목록 기준"
DELETED_SUFFIX = " (삭제됨)"
OTHER_WORKSPACE = ("w:other", "기타")
JIRA_STATES = {"new": "할 일", "indeterminate": "진행 중", "done": "완료", "other": "기타"}
SS_STATES = {"todo": "할 일", "prog": "진행", "done": "완료", "hold": "보류", "other": "기타"}
TOP_SIZE = 10
LEVEL_KEYS = {"jira": ("space", "project", "ticket"), "smartsheet": ("workspace", "sheet", "row")}


@dataclass
class ToolFacts:
    accounts: frozenset[str]
    accounts_note: str | None
    used_keys: frozenset[str]
    last_by_key: dict[str, date]
    items_by_key: dict[str, set[int]]
    units_by_key: dict[str, dict[int, int]]
    item_units: dict[int, int]
    unit_names: dict[int, str]
    node_items: dict[str, set[int]] = field(default_factory=dict)
    item_last_by_key: dict[str, dict[int, date]] = field(default_factory=dict)
    unit_infos: dict[str, dict] = field(default_factory=dict)


@dataclass(frozen=True)
class Unit:
    node_id: str
    name: str
    alive: bool
    group: tuple[str, str] | None = None
    group_alive: bool = False


def labelled(name: str, deleted: bool) -> str:
    return f"{name}{DELETED_SUFFIX}" if deleted else name


def period_accounts(tool: str, p: Period) -> tuple[frozenset[str], str | None]:
    found = accounts.list_on(tool, p.end, p.today)
    if found is None:
        return frozenset(accounts.account_list(tool)), BEFORE_SAVED_NOTE
    saved_day, keys = found
    return keys, (f"{saved_day:%m-%d} 목록 기준" if saved_day < p.end else None)


def jira_units() -> dict[int, Unit]:
    return {
        unit_id: Unit(f"j:{unit_id}", labelled(name or key, deleted), not deleted)
        for unit_id, key, name, deleted in JiraProject.objects.values_list("id", "key", "name", "is_deleted")
    }


def ss_units() -> tuple[dict[int, Unit], int]:
    workspaces = {
        ws_id: (labelled(name, deleted), not deleted)
        for ws_id, name, deleted in SsWorkspace.objects.values_list("id", "name", "is_deleted")
    }
    units = {}
    for sheet_id, name, ws_id, deleted in SsSheet.objects.values_list("id", "name", "workspace_id", "is_deleted"):
        ws_name, ws_alive = workspaces.get(ws_id, (None, False))
        group = OTHER_WORKSPACE if ws_id is None else (f"w:{ws_id}", ws_name)
        units[sheet_id] = Unit(f"s:{sheet_id}", labelled(name, deleted), ws_id is not None and not deleted,
                               group, ws_alive)
    return units, sum(1 for _, alive in workspaces.values() if alive)


def missing_unit(tool: str, unit_id: int) -> Unit:
    if tool == "jira":
        return Unit(f"j:{unit_id}", str(unit_id), False)
    return Unit(f"s:{unit_id}", str(unit_id), False, OTHER_WORKSPACE)


def item_states(tool: str, period_rows) -> dict[int, str]:
    item_ids = period_rows.values("item_id")
    if tool == "jira":
        issues = JiraIssue.objects.filter(id__in=item_ids).values_list("id", "status_category", "is_deleted")
        return {
            issue_id: category if not deleted and category in JIRA_STATES else "other"
            for issue_id, category, deleted in issues
        }
    rows = SsRow.objects.filter(id__in=item_ids).values_list("id", "status", "is_deleted")
    return {row_id: "other" if deleted else ss_cat(status) for row_id, status, deleted in rows}


def last_days_by(tool: str, end: date, field: str) -> dict:
    return dict(
        Activity.objects.filter(tool=tool, day__lte=end).values(field).annotate(last=Max("day"))
        .values_list(field, "last")
    )


def grow_tree(
    paths: dict[int, list[tuple[str, str, bool]]], item_last: dict[int, date], item_users: dict[int, set[str]],
    end: date,
) -> list[dict]:
    root: dict = {}
    for item, path in paths.items():
        level = root
        for node_id, name, dated in path:
            node = level.setdefault(
                node_id,
                {"name": name, "items": set(), "users": set(), "last": item_last[item], "dated": dated, "kids": {}},
            )
            node["items"].add(item)
            node["users"] |= item_users[item]
            node["last"] = max(node["last"], item_last[item])
            level = node["kids"]
    return finish_tree(root, end)


def finish_tree(level: dict, end: date) -> list[dict]:
    nodes = [
        {
            "id": node_id,
            "name": node["name"],
            "value": len(node["items"]),
            "people": len(node["users"]),
            "last_days": (end - node["last"]).days if node["dated"] else None,
            "children": finish_tree(node["kids"], end),
        }
        for node_id, node in level.items()
    ]
    return sorted(nodes, key=lambda n: (-n["value"], n["name"]))


def info_of(infos: dict[str, dict], node_id: str) -> dict:
    return infos.get(node_id) or project_info.empty_info()


def add_unit_infos(tool: str, tree: list[dict], quiet: list[dict], infos: dict[str, dict]) -> None:
    units = tree if tool == "jira" else [*tree, *(sheet for workspace in tree for sheet in workspace["children"])]
    for node in [*units, *quiet]:
        node.update(info_of(infos, node["id"]))


def fill_pending(tool: str, p: Period, first_day: date | None) -> int:
    if tool != "jira" or first_day is None:
        return 0
    return fill_jira.pending_count(max(p.start, first_day), min(p.end, p.today - timedelta(days=1)))


def per_person(item_count: int, used: int) -> int:
    if used == 0:
        return 0
    return int((Decimal(item_count) / Decimal(used)).quantize(Decimal("1"), ROUND_HALF_UP))


def summarize_tool(tool: str, p: Period) -> tuple[dict, ToolFacts]:
    accounts.check_tool(tool)
    account_keys, accounts_note = period_accounts(tool, p)
    period_rows = Activity.objects.filter(tool=tool, day__gte=p.start, day__lte=p.end)
    rows = list(period_rows.order_by("day", "id").values_list("user_key", "unit_id", "item_id", "day"))
    last_by_key = last_days_by(tool, p.end, "user_key")
    unit_last = last_days_by(tool, p.end, "unit_id")
    if tool == "jira":
        units, alive_groups = jira_units(), None
        state_names = JIRA_STATES
    else:
        units, alive_groups = ss_units()
        state_names = SS_STATES
    states = item_states(tool, period_rows)

    item_unit: dict[int, int] = {}
    item_last: dict[int, date] = {}
    items_by_key: dict[str, set[int]] = defaultdict(set)
    item_users: dict[int, set[str]] = defaultdict(set)
    item_last_by_key: dict[str, dict[int, date]] = defaultdict(dict)
    day_items: dict[date, set[int]] = defaultdict(set)
    for user_key, unit_id, item_id, day in rows:
        item_unit[item_id] = unit_id
        item_last[item_id] = day
        items_by_key[user_key].add(item_id)
        item_users[item_id].add(user_key)
        item_last_by_key[user_key][item_id] = day
        day_items[day].add(item_id)
    for unit_id in set(item_unit.values()) - units.keys():
        units[unit_id] = missing_unit(tool, unit_id)

    used_keys = frozenset(account_keys & items_by_key.keys())
    account_items = set().union(*(items_by_key[key] for key in used_keys))
    units_by_key = {
        key: dict(Counter(item_unit[item] for item in items)) for key, items in items_by_key.items()
    }

    paths = {}
    node_items: dict[str, set[int]] = defaultdict(set)
    for item, unit_id in item_unit.items():
        unit = units[unit_id]
        state = states.get(item, "other")
        path = [(unit.node_id, unit.name, True), (f"{unit.node_id}:{state}", state_names[state], False)]
        paths[item] = [(*unit.group, True), *path] if unit.group else path
        for node_id, _, _ in paths[item]:
            node_items[node_id].add(item)
    tree = grow_tree(paths, item_last, item_users, p.end)

    unit_values = Counter(item_unit.values())
    period_units = {unit_id for _, unit_id, _, _ in rows}
    top = sorted(({"id": units[u].node_id, "name": units[u].name, "value": v} for u, v in unit_values.items()),
                 key=lambda t: (-t["value"], t["name"]))[:TOP_SIZE]
    active_units = [units[u] for u in unit_values if units[u].alive]
    quiet = sorted(
        (
            {"id": unit.node_id, "name": unit.name,
             "last_day": unit_last[u].isoformat() if u in unit_last else None,
             "workspace": unit.group[1] if unit.group else None}
            for u, unit in units.items()
            if unit.alive and u not in period_units
        ),
        key=lambda q: (q["last_day"] is not None, q["last_day"] or "", q["name"]),
    )
    alive_units = sum(1 for unit in units.values() if unit.alive)
    top_key, unit_key, item_key = LEVEL_KEYS[tool]
    if tool == "jira":
        first_level = {"key": top_key, "total": alive_units, "active": len(active_units)}
    else:
        active_groups = {unit.group for unit in active_units if unit.group_alive}
        first_level = {"key": top_key, "total": alive_groups, "active": len(active_groups)}
    levels = [
        first_level,
        {"key": unit_key, "total": alive_units, "active": len(active_units)},
        {"key": item_key, "total": None, "active": len(item_unit)},
    ]
    daily = [
        {"day": day.isoformat(), "value": len(day_items.get(day, ()))}
        for day in (p.start + timedelta(days=n) for n in range(p.days))
    ]
    first_day = accounts.history_from(tool)
    infos = project_info.unit_infos(tool, first_day)
    add_unit_infos(tool, tree, quiet, infos)

    result = {
        "accounts": len(account_keys),
        "accounts_note": accounts_note,
        "used": len(used_keys),
        "unused": len(account_keys) - len(used_keys),
        "outsiders": len(items_by_key.keys() - account_keys),
        "items": len(item_unit),
        "account_items": len(account_items),
        "per_person": per_person(len(account_items), len(used_keys)),
        "levels": levels,
        "tree": tree,
        "daily": daily,
        "top": top,
        "quiet": quiet,
        "history_from": first_day.isoformat() if first_day else None,
        "fill_pending": fill_pending(tool, p, first_day),
    }
    facts = ToolFacts(
        accounts=account_keys,
        accounts_note=accounts_note,
        used_keys=used_keys,
        last_by_key=last_by_key,
        items_by_key=dict(items_by_key),
        units_by_key=units_by_key,
        item_units=item_unit,
        unit_names={unit_id: units[unit_id].name for unit_id in unit_values},
        node_items=dict(node_items),
        item_last_by_key=dict(item_last_by_key),
        unit_infos=infos,
    )
    return result, facts
