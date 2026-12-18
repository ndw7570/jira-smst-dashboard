from collections.abc import Mapping
from datetime import date, timedelta

from usage.services.period import Period, PeriodError, parse_day
from usage.services.persons import counted_people
from usage.services.tool_summary import summarize_tool

TOOLS = ("jira", "smartsheet")


class DayError(ValueError):
    pass


def parse_day_query(params: Mapping[str, str], today: date, max_days: int) -> tuple[str, date]:
    tool = params.get("tool") or ""
    if tool not in TOOLS:
        raise DayError("tool 은 jira 또는 smartsheet 입니다")
    try:
        day = parse_day(params.get("day") or "")
    except PeriodError as error:
        raise DayError(str(error)) from error
    if day > today:
        raise DayError("날짜가 오늘보다 늦습니다")
    if day < today - timedelta(days=max_days - 1):
        raise DayError(f"최근 {max_days}일 안의 날짜만 볼 수 있습니다")
    return tool, day


def unit_nodes(tool: str, tree: list[dict]) -> list[dict]:
    nodes = tree if tool == "jira" else [sheet for workspace in tree for sheet in workspace["children"]]
    units = [{"id": n["id"], "name": n["name"], "value": n["value"], "people": n["people"]} for n in nodes]
    return sorted(units, key=lambda unit: (-unit["value"], unit["name"]))


def day_detail(tool: str, day: date, today: date) -> dict:
    result, facts = summarize_tool(tool, Period(day, day, today))
    return {
        "tool": tool,
        "day": day.isoformat(),
        "items": result["daily"][0]["value"],
        "people": len(facts.items_by_key),
        "persons": counted_people(tool, facts.items_by_key, facts.accounts),
        "outsiders": result["outsiders"],
        "units": unit_nodes(tool, result["tree"]),
    }
