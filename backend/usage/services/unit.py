import re
from collections import defaultdict

from django.db.models import Max

from usage.models import Activity, JiraProject, SsSheet, SsWorkspace
from usage.services.judge import person_key
from usage.services.period import Period
from usage.services.persons import account_people, counted_people
from usage.services.tool_summary import ToolFacts, info_of, labelled, summarize_tool

UNIT_ID = re.compile(r"([jws]):(\d{1,18}|other)")
KINDS = {"j": ("jira", "space"), "w": ("smartsheet", "workspace"), "s": ("smartsheet", "sheet")}


class UnitNotFound(LookupError):
    pass


def parse_unit_id(node_id: str) -> tuple[str, str]:
    match = UNIT_ID.fullmatch(node_id)
    if match is None or (match[2] == "other" and match[1] != "w"):
        raise UnitNotFound(node_id)
    return KINDS[match[1]]


def find_node(tree: list[dict], node_id: str) -> tuple[dict | None, dict | None]:
    for top in tree:
        if top["id"] == node_id:
            return top, None
        for child in top["children"]:
            if child["id"] == node_id:
                return child, top
    return None, None


def workspace_ref(workspace: SsWorkspace) -> dict:
    return {"id": f"w:{workspace.id}", "name": labelled(workspace.name, workspace.is_deleted)}


def quiet_unit(kind: str, node_id: str) -> tuple[str, dict | None]:
    raw = node_id.split(":")[1]
    if raw == "other":
        raise UnitNotFound(node_id)
    if kind == "space":
        project = JiraProject.objects.filter(id=int(raw), is_deleted=False).first()
        if project is None:
            raise UnitNotFound(node_id)
        return project.name or project.key, None
    if kind == "workspace":
        workspace = SsWorkspace.objects.filter(id=int(raw), is_deleted=False).first()
        if workspace is None:
            raise UnitNotFound(node_id)
        return workspace.name, None
    sheet = (
        SsSheet.objects.select_related("workspace")
        .filter(id=int(raw), is_deleted=False, workspace__isnull=False).first()
    )
    if sheet is None:
        raise UnitNotFound(node_id)
    return sheet.name, workspace_ref(sheet.workspace)


def unit_persons(tool: str, participants: dict[str, set[int]], facts: ToolFacts) -> list[dict]:
    listed = frozenset(participants.keys() & facts.accounts)
    groups: dict[str, dict] = {}
    for key, (name, email) in sorted(account_people(tool, listed).items()):
        group = groups.setdefault(
            person_key(email, name) or f"u:{key}", {"name": "", "email": email, "items": set(), "last": None},
        )
        group["name"] = group["name"] or name or key
        group["items"] |= participants[key]
        last = max(facts.item_last_by_key[key][item] for item in participants[key])
        group["last"] = last if group["last"] is None else max(group["last"], last)
    views = [
        {"name": g["name"], "email": g["email"], "count": len(g["items"]), "last": g["last"].isoformat(),
         "listed": True}
        for g in groups.values()
    ]
    return sorted(views, key=lambda view: (-view["count"], view["name"], view["email"]))


def unit_activity(tool: str, kind: str, node_id: str):
    raw = node_id.split(":")[1]
    if kind != "workspace":
        return Activity.objects.filter(tool=tool, unit_id=int(raw))
    sheets = SsSheet.objects.filter(workspace__isnull=True) if raw == "other" else SsSheet.objects.filter(
        workspace_id=int(raw),
    )
    return Activity.objects.filter(tool=tool, unit_id__in=sheets.values("id"))


def last_activity(tool: str, kind: str, node_id: str, p: Period, facts: ToolFacts) -> tuple[str | None, list[dict]]:
    rows = unit_activity(tool, kind, node_id).filter(day__lte=p.end)
    last = rows.aggregate(last=Max("day"))["last"]
    if last is None:
        return None, []
    participants: dict[str, set[int]] = defaultdict(set)
    for user_key, item_id in rows.filter(day=last).values_list("user_key", "item_id"):
        participants[user_key].add(item_id)
    return last.isoformat(), counted_people(tool, participants, facts.accounts)


def unit_detail(node_id: str, p: Period) -> dict:
    tool, kind = parse_unit_id(node_id)
    result, facts = summarize_tool(tool, p)
    node, parent = find_node(result["tree"], node_id)
    if node is None:
        name, parent_ref = quiet_unit(kind, node_id)
        node = {"name": name, "value": 0, "people": 0, "last_days": None, "children": []}
    else:
        parent_ref = None if parent is None else {"id": parent["id"], "name": parent["name"]}
    unit_items = facts.node_items.get(node_id, set())
    participants = {
        key: hits for key, owned in facts.items_by_key.items() if (hits := owned & unit_items)
    }
    last_day, last_persons = last_activity(tool, kind, node_id, p, facts)
    return {
        "id": node_id,
        "name": node["name"],
        "tool": tool,
        "kind": kind,
        "parent": parent_ref,
        "period": {"from": p.start.isoformat(), "to": p.end.isoformat(), "days": p.days},
        "items": node["value"],
        "people": node["people"],
        "last_days": node["last_days"],
        "persons": unit_persons(tool, participants, facts),
        "outsiders": len(participants.keys() - facts.accounts),
        "children": node["children"],
        "last_day": last_day,
        "last_persons": last_persons,
        **info_of(facts.unit_infos, node_id),
    }
