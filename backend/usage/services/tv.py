import re
from collections import Counter
from datetime import date, datetime, timedelta
from decimal import ROUND_HALF_UP, Decimal

from django.conf import settings
from django.db.models import Min

from usage.models import AccountDay, AccountEvent, Activity
from usage.services import accounts, reclaim, summary
from usage.services.api_time import kst_day
from usage.services.period import Period
from usage.services.tool_summary import summarize_tool

TV_DAYS = 30
MONTHS = 6
TOP_SIZE = 5
LIST_SIZE = 5
PERSON_ROWS = 7
REVIEW_AFTER = 90
KINDS = ("added", "changed", "removed")
TOOLS = ("jira", "smartsheet")
STATE_FIELDS = ("at", "error", "stale")
RECLAIM_FIELDS = ("target", "reclaimed", "new", "remaining", "note")
SEAT_FIELDS = ("seats", "unused", "freed", "reused", "freed_total")
PERSON_BINS = {"d1_30": "1-30", "d31_60": "31-60", "d61_90": "61-90", "d91": f"{REVIEW_AFTER}+", "before": "none"}
MASK_KOREAN = "○○"
MASK_OTHER = "***"
NO_NAME = "이름 없음"
NOTE_DATE = re.compile(r"\d{4}-\d{2}-\d{2}")


def mask(name: str | None) -> str:
    text = (name or "").strip()
    if not text or not text[0].isalpha():
        return NO_NAME
    first = text[0]
    if first.upper() == first.lower():
        return first + MASK_KOREAN
    second = text[1] if len(text) > 1 and text[1].isalpha() else ""
    return (first + second).upper() + MASK_OTHER


def percent(part: int | None, whole: int | None) -> int | None:
    if part is None or not whole:
        return None
    return int((Decimal(part) * 100 / Decimal(whole)).quantize(Decimal("1"), ROUND_HALF_UP))


def tv_period(today: date) -> Period:
    return Period(today - timedelta(days=TV_DAYS - 1), today, today)


def headline(result: dict) -> dict:
    return {
        "accounts": result["accounts"],
        "used": result["used"],
        "unused": result["unused"],
        "items": result["items"],
        "per_person": result["per_person"],
        "used_rate": percent(result["used"], result["accounts"]),
    }


def total_headline(results: list[dict]) -> dict | None:
    total = summary.tool_total(results)
    if total is None:
        return None
    return {**total, "used_rate": percent(total["used"], total["accounts"])}


def month_ends(today: date) -> list[tuple[date, date]]:
    ends = []
    this_month = first = today.replace(day=1)
    for _ in range(MONTHS):
        end = today if first == this_month else next_month(first) - timedelta(days=1)
        ends.append((first, end))
        first = (first - timedelta(days=1)).replace(day=1)
    return list(reversed(ends))


def next_month(first: date) -> date:
    return (first + timedelta(days=32)).replace(day=1)


def month_list(tool: str, first: date, end: date, today: date) -> frozenset[str] | None:
    if end == today:
        return frozenset(accounts.account_list(tool))
    day = (
        AccountDay.objects.filter(tool=tool, day__gte=first, day__lte=end)
        .order_by("-day").values_list("day", flat=True).first()
    )
    if day is None:
        return None
    return frozenset(AccountDay.objects.filter(tool=tool, day=day).values_list("user_key", flat=True))


def reclaimed_in(tool: str, first: date, end: date, history: date | None) -> int | None:
    if history is None or first - timedelta(days=TV_DAYS) < history:
        return None
    removed = AccountEvent.objects.filter(tool=tool, kind=AccountEvent.Kind.REMOVED, day__gte=first, day__lte=end)
    return sum(
        1 for key, day in removed.values_list("user_key", "day")
        if not Activity.objects.filter(
            tool=tool, user_key=key, day__gte=day - timedelta(days=TV_DAYS), day__lt=day,
        ).exists()
    )


def month_series(tool: str, today: date) -> dict:
    seats, unused, reclaimed = [], [], []
    history = accounts.history_from(tool)
    for first, end in month_ends(today):
        month = f"{first:%Y-%m}"
        keys = month_list(tool, first, end, today)
        if keys is None:
            seats.append({"month": month, "value": None})
            unused.append({"month": month, "value": None})
        else:
            active = set(
                Activity.objects.filter(
                    tool=tool, user_key__in=keys, day__gte=end - timedelta(days=TV_DAYS - 1), day__lte=end,
                ).values_list("user_key", flat=True).distinct()
            )
            seats.append({"month": month, "value": len(keys)})
            unused.append({"month": month, "value": len(keys - active)})
        reclaimed.append({"month": month, "value": reclaimed_in(tool, first, end, history)})
    return {"seat_months": seats, "unused_months": unused, "reclaimed_months": reclaimed}


def tool_reclaim_view(block: dict) -> dict:
    view = {field: block[field] for field in RECLAIM_FIELDS}
    view["rate"] = percent(block["reclaimed"], block["target"])
    return view


def tool_view(tool: str, result: dict, prev: dict, p: Period) -> dict:
    return {
        **headline(result),
        "accounts_note": result["accounts_note"],
        "prev": headline(prev),
        "daily": result["daily"],
        "top": [{"id": t["id"], "name": t["name"], "value": t["value"]} for t in result["top"][:TOP_SIZE]],
        **month_series(tool, p.today),
        "reclaim": tool_reclaim_view(result["reclaim"]),
    }


def event_counts(events: list[tuple]) -> dict:
    counts = Counter(kind for _, _, kind in events)
    return {kind: counts.get(kind, 0) for kind in KINDS}


def events_view(p: Period) -> dict:
    rows = list(
        AccountEvent.objects.filter(day__gte=p.start, day__lte=p.end).values_list("day", "tool", "kind")
    )
    prev_rows = list(
        AccountEvent.objects.filter(day__gte=p.prev_start, day__lte=p.prev_end).values_list("day", "tool", "kind")
    )
    by_day = {
        p.start + timedelta(days=n): {"day": (p.start + timedelta(days=n)).isoformat(), **dict.fromkeys(KINDS, 0)}
        for n in range(p.days)
    }
    for day, _, kind in rows:
        by_day[day][kind] += 1
    recent = list(
        AccountEvent.objects.filter(day__gte=p.start, day__lte=p.end).order_by("-day", "-id")[:LIST_SIZE]
    )
    names = {}
    for tool in TOOLS:
        keys = {event.user_key for event in recent if event.tool == tool}
        if keys:
            names[tool] = reclaim.people(tool, keys)
    return {
        "totals": event_counts(rows),
        "by_tool": {tool: event_counts([r for r in rows if r[1] == tool]) for tool in TOOLS},
        "prev": event_counts(prev_rows),
        "daily": list(by_day.values()),
        "recent": [
            {
                "day": event.day.isoformat(),
                "tool": event.tool,
                "kind": event.kind,
                "name": mask(names[event.tool].get(event.user_key, (event.user_key, ""))[0]),
                "reason": event.reason,
            }
            for event in recent
        ],
    }


def reclaimed_list_view(tools: dict) -> list[dict]:
    entries = [
        {"day": entry["day"], "tool": tool, "name": mask(entry["name"]), "reason": entry["reason"]}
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


def persons_view(persons: list[dict], idle_bins: list[dict]) -> dict:
    used = sum(1 for row in persons if any(row[c] is not None and row[c]["used"] for c in ("j", "s")))
    bins = {PERSON_BINS[entry["key"]]: entry["value"] for entry in idle_bins}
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


def tool_seats(tool: str, result: dict) -> dict:
    block = result["reclaim"]
    freed, new = block["reclaimed"], block["new"]
    return {
        "seats": result["accounts"],
        "unused": result["unused"],
        "freed": freed,
        "reused": None if freed is None or new is None else min(freed, new),
        "freed_total": AccountEvent.objects.filter(tool=tool, kind=AccountEvent.Kind.REMOVED).count(),
    }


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


def first_covered_month(history: date | None) -> date | None:
    if history is None:
        return None
    ready = history + timedelta(days=TV_DAYS)
    return ready if ready.day == 1 else next_month(ready.replace(day=1))


def since_view(present: list[str], reclaims: list[dict]) -> dict:
    record = latest([first_saved_day(tool) for tool in present])
    activity = latest([accounts.history_from(tool) for tool in present])
    reclaim_days = [note_day(block["note"]) for block in reclaims if block["target"] is None]
    return {
        "months": since_entry(record, record and next_month(record.replace(day=1))),
        "events": since_entry(record, record and record + timedelta(days=1)),
        "reclaim": since_entry(record, max(reclaim_days) if reclaim_days and None not in reclaim_days else None),
        "review": since_entry(activity, activity and activity + timedelta(days=REVIEW_AFTER)),
        "reclaimed_months": since_entry(activity, first_covered_month(activity)),
    }


def reclaim_total_view(total: dict) -> dict:
    return {**total, "rate": percent(total["reclaimed"], total["target"])}


def build(now: datetime) -> dict:
    p = tv_period(kst_day(now))
    prev_period = Period(p.prev_start, p.prev_end, p.today)
    result = summary.summarize(p, now)
    tools = {}
    parts, prev_parts = [], []
    for tool in TOOLS:
        if result["tools"][tool] is None:
            tools[tool] = None
            continue
        prev_result, _ = summarize_tool(tool, prev_period)
        tools[tool] = tool_view(tool, result["tools"][tool], prev_result, p)
        parts.append(result["tools"][tool])
        prev_parts.append(prev_result)
    total = total_headline(parts)
    if total is not None:
        total["prev"] = total_headline(prev_parts)
    seats = seats_view(result["tools"])
    return {
        "today": result["today"],
        "period": result["period"],
        "prev": result["prev"],
        "tools": tools,
        "total": total,
        "idle_bins": result["idle_bins"],
        "events": events_view(p),
        "persons": persons_view(result["persons"], result["idle_bins"]),
        "reclaim_total": reclaim_total_view(result["reclaim_total"]),
        "reclaimed_list": reclaimed_list_view(result["tools"]),
        "seats": seats,
        "money": money_view(seats, tools),
        "J": {field: result["J"][field] for field in STATE_FIELDS},
        "S": {field: result["S"][field] for field in STATE_FIELDS},
        "since": since_view(
            [tool for tool in TOOLS if result["tools"][tool] is not None],
            [result["tools"][tool]["reclaim"] for tool in TOOLS if result["tools"][tool] is not None],
        ),
    }
