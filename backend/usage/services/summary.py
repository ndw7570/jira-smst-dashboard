from datetime import date, datetime

from django.conf import settings

from usage.models import CollectRun
from usage.services import reclaim, status
from usage.services.months import month_keys, seat_months
from usage.services.period import Period
from usage.services.persons import build_persons
from usage.services.risk import jira_risk_rows, jira_risk_total, risk_rows
from usage.services.tool_summary import ToolFacts, summarize_tool

TOOLS = {"jira": ("J", CollectRun.Tool.JIRA), "smartsheet": ("S", CollectRun.Tool.SMARTSHEET)}


def covered_days(start: date, end: date, history_from: str | None) -> int:
    if history_from is None:
        return 0
    return max(0, (end - max(start, date.fromisoformat(history_from))).days + 1)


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
        result["seat_months"] = seat_months(month_keys(tool, p.today))
        tools[tool] = result
    return {
        "today": p.today.isoformat(),
        "period": {"from": p.start.isoformat(), "to": p.end.isoformat(), "days": p.days},
        "prev": {
            "from": p.prev_start.isoformat(),
            "to": p.prev_end.isoformat(),
            "covered": {
                tool: None if result is None else covered_days(p.prev_start, p.prev_end, result["history_from"])
                for tool, result in tools.items()
            },
        },
        "max_days": settings.DASHBOARD_MAX_DAYS,
        "tools": tools,
        "reclaim_total": reclaim.reclaim_total(tools),
        "persons": build_persons(p, facts),
        "risk": None if tools["smartsheet"] is None else risk_rows(),
        "risk_jira": None if tools["jira"] is None else jira_risk_rows(p.today),
        "risk_jira_total": None if tools["jira"] is None else jira_risk_total(),
        **states,
        "site": status.site_labels(),
    }, facts
