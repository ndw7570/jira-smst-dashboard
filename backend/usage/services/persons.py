from collections import Counter
from dataclasses import dataclass, field

from usage.models import JiraUser, SsUser
from usage.services.judge import person_key
from usage.services.period import Period
from usage.services.tool_summary import ToolFacts

TOOL_CELLS = {"jira": "j", "smartsheet": "s"}


@dataclass
class Person:
    names: dict[str, str] = field(default_factory=dict)
    emails: dict[str, str] = field(default_factory=dict)
    keys: dict[str, list[str]] = field(default_factory=dict)


def account_people(tool: str, keys: frozenset[str]) -> dict[str, tuple[str, str]]:
    if tool == "jira":
        rows = JiraUser.objects.filter(account_id__in=keys).values_list("account_id", "display_name", "email")
        found = {key: (name or "", (email or "").lower()) for key, name, email in rows}
        return {key: found.get(key, ("", "")) for key in keys}
    names = dict(SsUser.objects.filter(email__in=keys).values_list("email", "name"))
    return {key: (names.get(key) or "", key.lower()) for key in keys}


def counted_people(tool: str, participants: dict[str, set[int]], listed: frozenset[str]) -> list[dict]:
    groups: dict[str, dict] = {}
    for key, (name, email) in sorted(account_people(tool, frozenset(participants.keys() & listed)).items()):
        group = groups.setdefault(person_key(email, name) or f"u:{key}", {"name": "", "email": email, "items": set()})
        group["name"] = group["name"] or name or key
        group["items"] |= participants[key]
    views = [{"name": g["name"], "email": g["email"], "count": len(g["items"])} for g in groups.values()]
    return sorted(views, key=lambda view: (-view["count"], view["name"], view["email"]))


def cell(keys: list[str], facts: ToolFacts) -> dict:
    items = set().union(*(facts.items_by_key.get(key, set()) for key in keys))
    lasts = [facts.last_by_key[key] for key in keys if key in facts.last_by_key]
    units = Counter(facts.item_units[item] for item in items)
    return {
        "used": any(key in facts.used_keys for key in keys),
        "last": max(lasts).isoformat() if lasts else None,
        "count": len(items),
        "units": sorted(([facts.unit_names[unit], count] for unit, count in units.items()),
                        key=lambda unit: (-unit[1], unit[0])),
    }


def person_view(person: Person, facts: dict[str, ToolFacts | None]) -> dict:
    first_key = next(iter(person.keys.values()))[0]
    name = person.names.get("jira") or person.names.get("smartsheet") or first_key
    email = person.emails.get("jira") or person.emails.get("smartsheet") or ""
    view = {"name": name, "email": email}
    for tool, column in TOOL_CELLS.items():
        keys = person.keys.get(tool)
        view[column] = cell(keys, facts[tool]) if keys else None
    return view


def has_unused(view: dict) -> bool:
    return any(view[column] is not None and not view[column]["used"] for column in TOOL_CELLS.values())


def build_persons(p: Period, facts: dict[str, ToolFacts | None]) -> list[dict]:
    people: dict[str, Person] = {}
    for tool in TOOL_CELLS:
        tool_facts = facts[tool]
        if tool_facts is None:
            continue
        for key, (name, email) in sorted(account_people(tool, tool_facts.accounts).items()):
            person = people.setdefault(person_key(email, name) or f"u:{key}", Person())
            person.keys.setdefault(tool, []).append(key)
            if name and tool not in person.names:
                person.names[tool] = name
            if email and tool not in person.emails:
                person.emails[tool] = email
    views = [person_view(person, facts) for person in people.values()]
    return sorted(views, key=lambda view: (not has_unused(view), view["name"], view["email"]))
