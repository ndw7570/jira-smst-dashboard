import re
from collections import Counter
from datetime import date, datetime, timedelta
from decimal import ROUND_HALF_UP, Decimal

from django.conf import settings
from django.db.models import Min

from usage.models import AccountDay, AccountEvent, JiraProject, MetricDay, SsSheet
from usage.services import accounts, people_work, reclaim, summary
from usage.services.api_time import kst_day
from usage.services.day import unit_nodes
from usage.services.months import TV_DAYS, month_series, next_month
from usage.services.period import Period
from usage.services.persons import TOOL_CELLS, build_persons
from usage.services.tool_summary import ToolFacts, last_days_by, per_person, summarize_tool

TOP_SIZE = 5
LIST_SIZE = 5
PERSON_ROWS = 7
REVIEW_AFTER = 90
KINDS = ("added", "changed", "removed")
CHANGE_REASONS = ("inactive", "reactivated", "unassigned", "declined", "seat_changed", "permission", "other")
TOOLS = ("jira", "smartsheet")
STATE_FIELDS = ("at", "error", "stale")
RECLAIM_FIELDS = ("target", "reclaimed", "new", "remaining", "note")
SEAT_FIELDS = ("seats", "unused", "freed", "reused", "freed_total")
PEOPLE_WINDOWS = (7, 30, 60, 90)
UNUSED_WINDOW = 30
UNIT_MODELS = {"jira": JiraProject, "smartsheet": SsSheet}
IDLE_BINS = (("1-30", 30), ("31-60", 60), ("61-90", 90))
MASK_DOT = "○"
SHORT_WORD = 3
MAX_DOTS = 2
NAME_TAG = re.compile(r"([^/(\[]*)(.*)", re.DOTALL)
MASK_OTHER = "***"
NO_NAME = "이름 없음"
NOTE_DATE = re.compile(r"\d{4}-\d{2}-\d{2}")
WORK_PEOPLE = 10
WORK_UNITS = 5
ACTIVE_RANK = 5
WORK_PERSON_FIELDS = (
    "activity", "activity_jira", "activity_smartsheet", "active_days", "unit_count", "task_total", "rate", "overdue",
)
WORK_UNIT_FIELDS = ("tool", "name", "todo", "doing", "done", "rate", "activity")


def mask(name: str | None) -> str:
    whole = (name or "").strip()
    text, tag = NAME_TAG.match(whole).groups()
    text = text.strip()
    if not text or not text[0].isalpha():
        return NO_NAME
    return mask_name(text) + tag


def mask_name(text: str) -> str:
    first, last = text[0], text[-1]
    tail = last if len(text) > 2 and last.isalpha() else ""
    if first.upper() == first.lower():
        text = "".join(text.split())
        return first + MASK_DOT * min(MAX_DOTS, max(1, len(text) - 2)) + tail
    second = text[1] if len(text) > 1 and text[1].isalpha() else ""
    if not second or len(text) <= SHORT_WORD:
        return first.upper() + MASK_OTHER
    return (first + second).upper() + MASK_OTHER + tail


def percent(part: int | None, whole: int | None) -> int | None:
    if part is None or not whole:
        return None
    return int((Decimal(part) * 100 / Decimal(whole)).quantize(Decimal("1"), ROUND_HALF_UP))


def tv_period(today: date) -> Period:
    return Period(today - timedelta(days=TV_DAYS - 1), today, today)


def account_items(facts: ToolFacts) -> int:
    return len(set().union(*(facts.items_by_key.get(key, set()) for key in facts.used_keys)))


def headline(result: dict) -> dict:
    return {
        "accounts": result["accounts"],
        "used": result["used"],
        "unused": result["unused"],
        "items": result["items"],
        "per_person": result["per_person"],
        "used_rate": percent(result["used"], result["accounts"]),
    }


def total_headline(parts: list[tuple[dict, ToolFacts]]) -> dict | None:
    if not parts:
        return None
    accounts_sum = sum(result["accounts"] for result, _ in parts)
    used = sum(result["used"] for result, _ in parts)
    return {
        "accounts": accounts_sum,
        "used": used,
        "unused": accounts_sum - used,
        "items": sum(result["items"] for result, _ in parts),
        "per_person": per_person(sum(account_items(facts) for _, facts in parts), used),
        "used_rate": percent(used, accounts_sum),
    }


def tool_reclaim_view(block: dict) -> dict:
    view = {field: block[field] for field in RECLAIM_FIELDS}
    view["rate"] = percent(block["reclaimed"], block["target"])
    return view


def unit_id(node_id: str) -> int:
    return int(node_id.split(":")[1])


def alive_unit_nodes(tool: str, result: dict) -> list[dict]:
    nodes = unit_nodes(tool, result["tree"])
    ids = [unit_id(node["id"]) for node in nodes]
    alive = set(UNIT_MODELS[tool].objects.filter(id__in=ids, is_deleted=False).values_list("id", flat=True))
    return [node for node in nodes if unit_id(node["id"]) in alive]


def units_view(alive_nodes: list[dict], result: dict) -> dict:
    active = len(alive_nodes)
    return {"total": active + len(result["quiet"]), "active": active}


def tool_view(tool: str, result: dict, prev: dict, p: Period) -> dict:
    alive_nodes = alive_unit_nodes(tool, result)
    return {
        **headline(result),
        "units": units_view(alive_nodes, result),
        "accounts_note": result["accounts_note"],
        "prev": headline(prev),
        "daily": result["daily"],
        "top": [{"id": t["id"], "name": t["name"], "value": t["value"]} for t in alive_nodes[:TOP_SIZE]],
        **month_series(tool, p.today),
        "reclaim": tool_reclaim_view(result["reclaim"]),
    }


def event_counts(events: list[tuple]) -> dict:
    counts = Counter(row[2] for row in events)
    return {kind: counts.get(kind, 0) for kind in KINDS}


def reason_counts(events: list[tuple]) -> dict:
    counts = Counter(row[3] or "other" for row in events if row[2] == "changed")
    return {reason: counts.get(reason, 0) for reason in CHANGE_REASONS}


def recent_line(event: AccountEvent, names: dict, actors: dict) -> dict:
    return {
        "day": event.day.isoformat(),
        "prev_day": event.prev_day.isoformat(),
        "tool": event.tool,
        "kind": event.kind,
        "name": mask(names[event.tool].get(event.user_key, (event.user_key, ""))[0]),
        "reason": event.reason,
        "detail": event.detail,
        "source": event.source,
        "changed_at": reclaim.iso_utc(event.changed_at),
        "actor": mask(actors.get(event.actor_key, event.actor_key)) if event.actor_key else None,
    }


def events_view(p: Period) -> dict:
    rows = list(
        AccountEvent.objects.filter(day__gte=p.start, day__lte=p.end).values_list("day", "tool", "kind", "reason")
    )
    prev_rows = list(
        AccountEvent.objects.filter(day__gte=p.prev_start, day__lte=p.prev_end)
        .values_list("day", "tool", "kind", "reason")
    )
    by_day = {
        p.start + timedelta(days=n): {"day": (p.start + timedelta(days=n)).isoformat(), **dict.fromkeys(KINDS, 0)}
        for n in range(p.days)
    }
    for day, _, kind, _ in rows:
        by_day[day][kind] += 1
    recent = list(
        AccountEvent.objects.filter(day__gte=p.start, day__lte=p.end).order_by("-day", "-id")[:LIST_SIZE]
    )
    names = {}
    for tool in TOOLS:
        keys = {event.user_key for event in recent if event.tool == tool}
        if keys:
            names[tool] = reclaim.people(tool, keys)
    actors = reclaim.actor_names(recent)
    return {
        "totals": event_counts(rows),
        "changed_by_reason": reason_counts(rows),
        "by_tool": {tool: event_counts([r for r in rows if r[1] == tool]) for tool in TOOLS},
        "prev": {**event_counts(prev_rows), "changed_by_reason": reason_counts(prev_rows)},
        "daily": list(by_day.values()),
        "recent": [recent_line(event, names, actors) for event in recent],
    }


def reclaimed_list_view(tools: dict) -> list[dict]:
    entries = [
        {
            "day": entry["day"], "tool": tool, "name": mask(entry["name"]),
            "kind": entry["kind"], "reason": entry["reason"],
        }
        for tool in TOOLS
        if tools[tool] is not None
        for entry in tools[tool]["reclaim"]["reclaimed_list"]
    ]
    dated = sorted((e for e in entries if e["day"]), key=lambda e: e["day"], reverse=True)
    return (dated + [e for e in entries if not e["day"]])[:LIST_SIZE]


def person_cell(cell: dict | None) -> dict | None:
    if cell is None:
        return None
    return {"used": cell["used"], "last": cell["last"], "count": cell["count"], "units": cell["units"]}


def idle_bin(last: str | None, today: date) -> str:
    if last is None:
        return "none"
    days = (today - date.fromisoformat(last)).days
    for label, upper in IDLE_BINS:
        if days <= upper:
            return label
    return f"{REVIEW_AFTER}+"


def persons_view(persons: list[dict], today: date) -> dict:
    cells = [[row[c] for c in ("j", "s") if row[c] is not None] for row in persons]
    used_flags = [any(cell["used"] for cell in row_cells) for row_cells in cells]
    bins = dict.fromkeys([label for label, _ in IDLE_BINS] + [f"{REVIEW_AFTER}+", "none"], 0)
    for row_cells, used in zip(cells, used_flags):
        if used:
            continue
        lasts = [cell["last"] for cell in row_cells if cell["last"]]
        bins[idle_bin(max(lasts) if lasts else None, today)] += 1
    used = sum(used_flags)
    return {
        "used": used,
        "unused": len(persons) - used,
        "review": bins[f"{REVIEW_AFTER}+"],
        "used_rate": percent(used, len(persons)),
        "idle_bins": bins,
        "rows": [
            {"name": mask(row["name"]), "j": person_cell(row["j"]), "s": person_cell(row["s"])}
            for row in persons[:PERSON_ROWS]
        ],
    }


def day_facts(tool: str, keys: frozenset[str], day: date) -> ToolFacts:
    return ToolFacts(
        accounts=keys,
        accounts_note=None,
        used_keys=frozenset(),
        last_by_key=last_days_by(tool, day, "user_key"),
        items_by_key={},
        units_by_key={},
        item_units={},
        unit_names={},
    )


def people_on(lists: dict[str, frozenset[str]], day: date) -> list[tuple[dict, date | None]]:
    facts = {tool: day_facts(tool, lists[tool], day) if tool in lists else None for tool in TOOLS}
    rows = build_persons(Period(day, day, day), facts)
    found = []
    for row in rows:
        lasts = [row[c]["last"] for c in TOOL_CELLS.values() if row[c] is not None and row[c]["last"]]
        found.append((row, date.fromisoformat(max(lasts)) if lasts else None))
    return found


def is_idle(last: date | None, day: date) -> bool:
    return last is None or (day - last).days >= UNUSED_WINDOW


def prev_unused(present: list[str], today: date) -> int | None:
    end = today - timedelta(days=UNUSED_WINDOW)
    starts = [accounts.history_from(tool) for tool in present]
    if not starts or None in starts or max(starts) > end - timedelta(days=UNUSED_WINDOW - 1):
        return None
    lists = {tool: accounts.list_on(tool, end, today) for tool in present}
    if None in lists.values():
        return None
    people = people_on({tool: found[1] for tool, found in lists.items()}, end)
    return sum(1 for _, last in people if is_idle(last, end))


def idle_line(row: dict, last: date | None, today: date) -> dict:
    return {
        "name": mask(row["name"]),
        "tools": [tool for tool, column in TOOL_CELLS.items() if row[column] is not None],
        "last": last.isoformat() if last else None,
        "days": (today - last).days if last else None,
    }


def longest_idle(people: list[tuple[dict, date | None]], today: date) -> list[dict]:
    lines = [idle_line(row, last, today) for row, last in people if is_idle(last, today)]
    lines.sort(key=lambda line: (line["last"] is not None, line["last"] or "", line["name"]))
    return lines[:LIST_SIZE]


def people_view(present: list[str], today: date) -> dict:
    people = people_on({tool: frozenset(accounts.account_list(tool)) for tool in present}, today)
    ages = [None if last is None else (today - last).days for _, last in people]
    within = {str(n): sum(1 for age in ages if age is not None and age < n) for n in PEOPLE_WINDOWS}
    return {
        "total": len(ages),
        "active_within": within,
        "over_90": sum(1 for age in ages if age is not None and age >= REVIEW_AFTER),
        "none": sum(1 for age in ages if age is None),
        "prev_unused": prev_unused(present, today),
        "longest_idle": longest_idle(people, today),
    }


def tool_seats(tool: str, result: dict) -> dict:
    block = result["reclaim"]
    freed, new = block["reclaimed"], block["new"]
    return {
        "seats": result["accounts"],
        "unused": result["unused"],
        "freed": freed,
        "reused": None if freed is None or new is None else min(freed, new),
        "freed_total": reclaim.leaving(AccountEvent.objects.filter(tool=tool)).count(),
        **bought_seats(tool),
    }


def bought_seats(tool: str) -> dict:
    if tool != "jira":
        return {"bought": None, "remaining": None}
    day = (
        MetricDay.objects.filter(tool=tool, name="seats_bought").order_by("-day").values_list("day", flat=True).first()
    )
    if day is None:
        return {"bought": None, "remaining": None}
    found = dict(
        MetricDay.objects.filter(tool=tool, day=day, name__in=["seats_bought", "seats_remaining"])
        .values_list("name", "value")
    )
    return {"bought": found.get("seats_bought"), "remaining": found.get("seats_remaining")}


def sum_or_none(values: list[int | None]) -> int | None:
    if not values or any(value is None for value in values):
        return None
    return sum(values)


def seats_view(tools: dict) -> dict:
    per_tool = {tool: tool_seats(tool, tools[tool]) if tools[tool] is not None else None for tool in TOOLS}
    present = [seats for seats in per_tool.values() if seats is not None]
    return {**per_tool, "total": {f: sum_or_none([s[f] for s in present]) for f in SEAT_FIELDS} if present else None}


def prices() -> dict[str, int] | None:
    found = {"jira": settings.TV_SEAT_PRICE_JIRA, "smartsheet": settings.TV_SEAT_PRICE_SMARTSHEET}
    if not settings.TV_SHOW_MONEY or any(price is None for price in found.values()):
        return None
    return found


def priced(per_tool: dict, field: str, price: dict[str, int]) -> int | None:
    return sum_or_none([
        None if seats[field] is None else seats[field] * price[tool]
        for tool, seats in per_tool.items() if seats is not None
    ])


def money_view(seats: dict, tools: dict) -> dict | None:
    price = prices()
    per_tool = {tool: seats[tool] for tool in TOOLS}
    if price is None or all(value is None for value in per_tool.values()):
        return None
    seat_cost = priced(per_tool, "seats", price)
    leaking = priced(per_tool, "unused", price)
    saved = priced(per_tool, "freed", price)
    not_bought = priced(per_tool, "reused", price)
    saved_total = priced(per_tool, "freed_total", price)
    steps = [seat_cost, leaking, saved, not_bought]
    months = [
        {
            "month": point["month"],
            "value": sum_or_none([
                None if tools[tool]["seat_months"][i]["value"] is None
                else tools[tool]["seat_months"][i]["value"] * price[tool]
                for tool in TOOLS if tools[tool] is not None
            ]),
        }
        for i, point in enumerate(next(tools[t] for t in TOOLS if tools[t] is not None)["seat_months"])
    ]
    return {
        "seat_cost": seat_cost,
        "leaking": leaking,
        "saved": saved,
        "not_bought": not_bought,
        "saved_total": saved_total,
        "annual": None if saved_total is None else saved_total * 12,
        "waterfall_end": None if None in steps else seat_cost - leaking + saved + not_bought,
        "months": months,
    }


def latest(values: list[date | None]) -> date | None:
    if not values or None in values:
        return None
    return max(values)


def first_saved_day(tool: str) -> date | None:
    return AccountDay.objects.filter(tool=tool).aggregate(first=Min("day"))["first"]


def note_day(note: str | None) -> date | None:
    found = NOTE_DATE.search(note or "")
    return date.fromisoformat(found.group()) if found else None


def since_entry(start: date | None, ready: date | None) -> dict | None:
    if start is None or ready is None:
        return None
    return {"from": start.isoformat(), "since": ready.isoformat()}


def since_view(present: list[str], reclaims: list[dict], days: int) -> dict:
    record = latest([first_saved_day(tool) for tool in present])
    activity = latest([accounts.history_from(tool) for tool in present])
    reclaim_days = [note_day(block["note"]) for block in reclaims if block["target"] is None]
    return {
        "months": since_entry(record, record and next_month(record.replace(day=1))),
        "events": since_entry(record, record and record + timedelta(days=1)),
        "reclaim": since_entry(
            record,
            max(reclaim_days) + timedelta(days=days - 1) if reclaim_days and None not in reclaim_days else None,
        ),
        "review": since_entry(activity, activity and activity + timedelta(days=REVIEW_AFTER)),
    }


def reclaim_total_view(total: dict) -> dict:
    return {**total, "rate": percent(total["reclaimed"], total["target"])}


def work_person_view(found: dict) -> dict:
    return {
        "name": mask(found["name"]),
        **{name: found[name] for name in WORK_PERSON_FIELDS},
        "units": [{name: unit[name] for name in WORK_UNIT_FIELDS} for unit in found["units"][:WORK_UNITS]],
        "units_more": max(0, len(found["units"]) - WORK_UNITS),
    }


def active_ranks(busy: list[dict]) -> dict:
    ranked = sorted(
        ({"name": mask(found["name"]), "activity": found["activity"]} for found in busy),
        key=lambda row: (-row["activity"], row["name"]),
    )
    rest = sorted(ranked[ACTIVE_RANK:], key=lambda row: (row["activity"], row["name"]))
    return {"top_active": ranked[:ACTIVE_RANK], "least_active": rest[:ACTIVE_RANK]}


def people_work_view(p: Period) -> dict:
    busy = [found for found in people_work.build(p)["people"] if found["activity"] > 0]
    busy.sort(key=lambda found: (-found["activity"], found["name"], found["key"]))
    least = sorted(busy[WORK_PEOPLE:], key=lambda found: (found["activity"], mask(found["name"]), found["key"]))
    return {
        "days": p.days,
        "people": [work_person_view(found) for found in busy[:WORK_PEOPLE]],
        "least_people": [work_person_view(found) for found in least[:WORK_PEOPLE]],
        **active_ranks(busy),
    }


def build(now: datetime, p: Period | None = None) -> dict:
    p = p or tv_period(kst_day(now))
    prev_period = Period(p.prev_start, p.prev_end, p.today)
    result, facts = summary.summarize_with_facts(p, now)
    tools = {}
    parts, prev_parts = [], []
    for tool in TOOLS:
        if result["tools"][tool] is None:
            tools[tool] = None
            continue
        prev_result, prev_facts = summarize_tool(tool, prev_period)
        tools[tool] = tool_view(tool, result["tools"][tool], prev_result, p)
        parts.append((result["tools"][tool], facts[tool]))
        prev_parts.append((prev_result, prev_facts))
    total = total_headline(parts)
    if total is not None:
        total["prev"] = total_headline(prev_parts)
    seats = seats_view(result["tools"])
    view = {
        "today": result["today"],
        "period": result["period"],
        "prev": result["prev"],
        "tools": tools,
        "total": total,
        "events": events_view(p),
        "persons": persons_view(result["persons"], p.today),
        "people": people_view([tool for tool in TOOLS if result["tools"][tool] is not None], p.today),
        "reclaim_total": reclaim_total_view(result["reclaim_total"]),
        "reclaimed_list": reclaimed_list_view(result["tools"]),
        "seats": seats,
        "money": money_view(seats, tools),
        "J": {field: result["J"][field] for field in STATE_FIELDS},
        "S": {field: result["S"][field] for field in STATE_FIELDS},
        "since": since_view(
            [tool for tool in TOOLS if result["tools"][tool] is not None],
            [result["tools"][tool]["reclaim"] for tool in TOOLS if result["tools"][tool] is not None],
            p.days,
        ),
    }
    if settings.PEOPLE_WORK_ENABLED and settings.PEOPLE_WORK_TV_ENABLED:
        view["people_work"] = people_work_view(p)
    return view
