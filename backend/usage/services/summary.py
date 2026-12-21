from datetime import date, datetime

from django.conf import settings

from usage.models import CollectRun
from usage.services import reclaim, status
from usage.services.period import Period
from usage.services.persons import build_persons
from usage.services.risk import risk_rows
from usage.services.tool_summary import ToolFacts, per_person, summarize_tool

TOOLS = {"jira": ("J", CollectRun.Tool.JIRA), "smartsheet": ("S", CollectRun.Tool.SMARTSHEET)}
TOTAL_FIELDS = ("accounts", "used", "unused", "items", "account_items")
IDLE_BINS = (("d1_30", "1~30일", 30), ("d31_60", "31~60일", 60), ("d61_90", "61~90일", 90), ("d91", "90일+", None))
BEFORE_BIN = ("before", "기록 전")
CELLS = ("j", "s")


def tool_total(blocks: list[dict]) -> dict | None:
    if not blocks:
        return None
    total = {name: sum(block[name] for block in blocks) for name in TOTAL_FIELDS}
    total["per_person"] = per_person(total["account_items"], total["used"])
    return total


def idle_key(last: str | None, today: date, history_from: str | None) -> str:
    if last is None or (history_from is not None and last < history_from):
        return BEFORE_BIN[0]
    days = (today - date.fromisoformat(last)).days
    return next(key for key, _, upper in IDLE_BINS if upper is None or days <= upper)


def idle_bins(persons: list[dict], today: date, history_from: str | None) -> list[dict]:
    counts = dict.fromkeys([key for key, _, _ in IDLE_BINS] + [BEFORE_BIN[0]], 0)
    for person in persons:
        cells = [person[column] for column in CELLS if person[column] is not None]
        if any(cell["used"] is True for cell in cells):
            continue
        lasts = [cell["last"] for cell in cells if cell["last"]]
        counts[idle_key(max(lasts) if lasts else None, today, history_from)] += 1
    labels = [(key, label) for key, label, _ in IDLE_BINS] + [BEFORE_BIN]
    return [{"key": key, "label": label, "value": counts[key]} for key, label in labels]


def earliest_history(tools: dict[str, dict | None]) -> str | None:
    found = [block["history_from"] for block in tools.values() if block is not None and block["history_from"]]
    return min(found) if found else None


def summarize(p: Period, now: datetime) -> dict:
    return summarize_with_facts(p, now)[0]


def summarize_with_facts(p: Period, now: datetime) -> tuple[dict, dict[str, ToolFacts | None]]:
    states = {}
    tools = {}
    facts = {}
    for tool, (state_key, run_tool) in TOOLS.items():
        states[state_key] = status.tool_state(run_tool, now)
        if states[state_key]["error"]:
            tools[tool] = facts[tool] = None
            continue
        result, facts[tool] = summarize_tool(tool, p)
        result["reclaim"] = reclaim.tool_reclaim(tool, p, facts[tool])
        tools[tool] = result
    persons = build_persons(p, facts)
    present = [block for block in tools.values() if block is not None]
    return {
        "today": p.today.isoformat(),
        "period": {"from": p.start.isoformat(), "to": p.end.isoformat(), "days": p.days},
        "prev": {"from": p.prev_start.isoformat(), "to": p.prev_end.isoformat()},
        "max_days": settings.DASHBOARD_MAX_DAYS,
        "tools": tools,
        "total": tool_total(present),
        "idle_bins": idle_bins(persons, p.today, earliest_history(tools)),
        "reclaim_total": reclaim.reclaim_total(tools),
        "persons": persons,
        "risk": None if tools["smartsheet"] is None else risk_rows(),
        **states,
        "site": status.site_labels(),
    }, facts
