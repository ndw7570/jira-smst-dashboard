from collections import defaultdict
from dataclasses import dataclass, field
from datetime import date, datetime, time, timedelta
from decimal import ROUND_HALF_UP, Decimal
from zoneinfo import ZoneInfo

from django.db.models import Max, Q

from usage.models import Activity, JiraIssue, JiraProject, JiraUser, SsSheet, SsUser
from usage.services.api_time import kst_day
from usage.services.judge import person_key
from usage.services.period import Period
from usage.services.tool_summary import period_accounts

KST = ZoneInfo("Asia/Seoul")
TOOLS = ("jira", "smartsheet")
TOOL_CHOICES = ("all", *TOOLS)
UNIT_PREFIX = {"jira": "j", "smartsheet": "s"}
JIRA_STAGES = {"new": "todo", "indeterminate": "doing", "done": "done"}
OTHER_STAGE = "doing"
STAGES = ("todo", "doing", "done")
APP_ACCOUNT = "app"
NO_USER = ("", "", "")
TASK_FIELDS = ("task_total", "todo", "doing", "done", "rate", "overdue")
DATE_FIELDS = ("start_date", "start_is_created", "end_date")


class InvalidTool(ValueError):
    pass


def rate(done: int, total: int | None) -> int | None:
    if not total:
        return None
    return int((Decimal(done) * 100 / Decimal(total)).quantize(Decimal("1"), ROUND_HALF_UP))


def stage_of(category: str) -> str:
    return JIRA_STAGES.get(category, OTHER_STAGE)


def ticket_start(start: date | None, created: datetime) -> tuple[date, bool]:
    return (start, True) if start is not None else (kst_day(created), False)


def dates_view(units: list) -> dict:
    starts = [unit.start for unit in units if unit.start is not None]
    if not starts:
        return dict.fromkeys(DATE_FIELDS)
    first = min(starts)
    ends = [unit.end for unit in units if unit.end is not None]
    return {
        "start_date": first.isoformat(),
        "start_is_created": not any(unit.start_real for unit in units if unit.start == first),
        "end_date": max(ends).isoformat() if ends else None,
    }


@dataclass
class UnitWork:
    tool: str
    unit_id: int
    name: str
    todo: int = 0
    doing: int = 0
    done: int = 0
    overdue: int = 0
    activity: int = 0
    sheet_rate: int | None = None
    start: date | None = None
    start_real: bool = False
    end: date | None = None

    @property
    def task_total(self) -> int:
        return self.todo + self.doing + self.done

    def add_dates(self, start: date, real: bool, due: date | None) -> None:
        if self.start is None or start < self.start:
            self.start, self.start_real = start, real
        elif start == self.start:
            self.start_real = self.start_real or real
        if due is not None and (self.end is None or due > self.end):
            self.end = due

    def view(self) -> dict:
        view = {"tool": self.tool, "id": f"{UNIT_PREFIX[self.tool]}:{self.unit_id}", "name": self.name}
        if self.tool == "jira":
            return {
                **view,
                "task_total": self.task_total,
                "todo": self.todo,
                "doing": self.doing,
                "done": self.done,
                "rate": rate(self.done, self.task_total),
                "overdue": self.overdue,
                **dates_view([self]),
                "activity": self.activity,
            }
        return {
            **view, **dict.fromkeys(TASK_FIELDS), **dict.fromkeys(DATE_FIELDS), "sheet_rate": self.sheet_rate,
            "activity": self.activity,
        }


@dataclass
class PersonWork:
    key: str
    names: dict[str, str] = field(default_factory=dict)
    emails: dict[str, str] = field(default_factory=dict)
    user_keys: set[tuple[str, str]] = field(default_factory=set)
    items: set[tuple[str, int]] = field(default_factory=set)
    day_items: dict[date, set[tuple[str, int]]] = field(default_factory=lambda: defaultdict(set))
    units: dict[tuple[str, int], UnitWork] = field(default_factory=dict)
    tools: set[str] = field(default_factory=set)
    account_tools: set[str] = field(default_factory=set)

    def items_of(self, tool: str) -> int:
        return sum(1 for item_tool, _ in self.items if item_tool == tool)

    def has_jira_key(self) -> bool:
        return any(tool == "jira" for tool, _ in self.user_keys)


def group_key(user_key: str, name: str, email: str) -> str:
    return person_key(email, name) or f"u:{user_key}"


def jira_user_facts(account_ids) -> dict[str, tuple[str, str, str]]:
    return {
        account_id: (name, (email or "").lower(), account_type)
        for account_id, name, email, account_type in JiraUser.objects.filter(account_id__in=account_ids)
        .values_list("account_id", "display_name", "email", "account_type")
    }


def person_jira_accounts(key: str, account_ids: list[str]) -> list[str]:
    facts = jira_user_facts(account_ids)
    found = []
    for account_id in account_ids:
        name, email, account_type = facts.get(account_id, NO_USER)
        if account_type != APP_ACCOUNT and group_key(account_id, name, email) == key:
            found.append(account_id)
    return found


class People:
    def __init__(self):
        self.by_user: dict[tuple[str, str], PersonWork | None] = {}
        self.people: dict[str, PersonWork] = {}

    def load(self, keys: dict[str, set[str]], listed: dict[str, frozenset[str]]) -> None:
        jira_keys = keys.get("jira", set())
        jira_listed = listed.get("jira", frozenset())
        jira_users = jira_user_facts(jira_keys)
        for account_id in sorted(jira_keys):
            name, email, account_type = jira_users.get(account_id, NO_USER)
            if account_type == APP_ACCOUNT:
                self.by_user[("jira", account_id)] = None
                continue
            self.join("jira", account_id, name, email, account_id in jira_listed)
        ss_keys = keys.get("smartsheet", set())
        ss_listed = listed.get("smartsheet", frozenset())
        ss_names = dict(SsUser.objects.filter(email__in=ss_keys).values_list("email", "name"))
        for email in sorted(ss_keys):
            self.join("smartsheet", email, ss_names.get(email) or "", email.lower(), email in ss_listed)

    def join(self, tool: str, user_key: str, name: str, email: str, listed: bool) -> None:
        key = group_key(user_key, name, email)
        found = self.people.setdefault(key, PersonWork(key))
        found.user_keys.add((tool, user_key))
        if listed:
            found.account_tools.add(tool)
        if name and tool not in found.names:
            found.names[tool] = name
        if email and tool not in found.emails:
            found.emails[tool] = email
        self.by_user[(tool, user_key)] = found

    def of(self, tool: str, user_key: str) -> PersonWork | None:
        return self.by_user.get((tool, user_key))


def kst_start(day: date) -> datetime:
    return datetime.combine(day, time.min, tzinfo=KST)


def alive_units(tools: tuple[str, ...]) -> dict[tuple[str, int], UnitWork]:
    found = {}
    if "jira" in tools:
        for unit_id, key, name in JiraProject.objects.filter(is_deleted=False).values_list("id", "key", "name"):
            found[("jira", unit_id)] = UnitWork("jira", unit_id, name or key)
    if "smartsheet" in tools:
        sheets = SsSheet.objects.filter(is_deleted=False).values_list("id", "name", "row_total", "done_total")
        for unit_id, name, row_total, done_total in sheets:
            found[("smartsheet", unit_id)] = UnitWork(
                "smartsheet", unit_id, name, sheet_rate=rate(done_total or 0, row_total),
            )
    return found


def period_rows(p: Period, tools: tuple[str, ...]) -> list[tuple]:
    return list(
        Activity.objects.filter(tool__in=tools, day__gte=p.start, day__lte=p.end)
        .order_by("day", "id").values_list("tool", "user_key", "unit_id", "item_id", "day")
    )


def task_range(p: Period):
    done_in_period = Q(
        status_category="done",
        status_changed_at__gte=kst_start(p.start),
        status_changed_at__lt=kst_start(p.end + timedelta(days=1)),
    )
    return (
        JiraIssue.objects.filter(is_deleted=False, is_subtask=False, assignee__isnull=False)
        .filter(~Q(status_category="done") | done_in_period)
    )


def jira_tasks(p: Period) -> list[tuple]:
    return list(
        task_range(p).values_list("assignee_id", "project_id", "status_category", "due_date", "start_date", "created_at")
    )


def unit_of(person: PersonWork, tool: str, unit_id: int, names: dict) -> UnitWork:
    unit = person.units.get((tool, unit_id))
    if unit is None:
        alive = names[(tool, unit_id)]
        unit = UnitWork(tool, unit_id, alive.name, sheet_rate=alive.sheet_rate)
        person.units[(tool, unit_id)] = unit
    return unit


def add_jira_tasks(people: People, tasks: list[tuple], names: dict, today: date) -> None:
    for account_id, project_id, category, due, start, created in tasks:
        person = people.of("jira", account_id)
        if person is None or ("jira", project_id) not in names:
            continue
        unit = unit_of(person, "jira", project_id, names)
        stage = stage_of(category)
        setattr(unit, stage, getattr(unit, stage) + 1)
        if stage != "done" and due is not None and due < today:
            unit.overdue += 1
        unit.add_dates(*ticket_start(start, created), due)
        person.tools.add("jira")


def add_activity(people: People, rows: list[tuple], names: dict) -> None:
    item_unit = {(tool, item_id): unit_id for tool, _, unit_id, item_id, _ in rows}
    for tool, user_key, _, item_id, day in rows:
        person = people.of(tool, user_key)
        if person is None:
            continue
        person.items.add((tool, item_id))
        person.day_items[day].add((tool, item_id))
        person.tools.add(tool)
    for person in people.people.values():
        for tool, item_id in person.items:
            unit_id = item_unit[(tool, item_id)]
            if (tool, unit_id) in names:
                unit_of(person, tool, unit_id, names).activity += 1


def last_days(people: People) -> dict[tuple[str, str], date]:
    keys = defaultdict(list)
    for person in people.people.values():
        for tool, user_key in person.user_keys:
            keys[tool].append(user_key)
    found = {}
    for tool, user_keys in keys.items():
        rows = (
            Activity.objects.filter(tool=tool, user_key__in=user_keys).values("user_key")
            .annotate(last=Max("day")).values_list("user_key", "last")
        )
        found.update({(tool, user_key): last for user_key, last in rows})
    return found


def jira_task_view(person: PersonWork) -> dict:
    if not person.has_jira_key():
        return {**dict.fromkeys(TASK_FIELDS), **dict.fromkeys(DATE_FIELDS)}
    units = [unit for unit in person.units.values() if unit.tool == "jira"]
    done = sum(unit.done for unit in units)
    task_total = sum(unit.task_total for unit in units)
    return {
        "task_total": task_total,
        "todo": sum(unit.todo for unit in units),
        "doing": sum(unit.doing for unit in units),
        "done": done,
        "rate": rate(done, task_total),
        "overdue": sum(unit.overdue for unit in units),
        **dates_view(units),
    }


def unit_order(unit: UnitWork) -> tuple:
    task_total = unit.task_total if unit.tool == "jira" else 0
    return -unit.activity, -task_total, unit.name, unit.unit_id


def person_view(person: PersonWork, p: Period, lasts: dict) -> dict:
    units = sorted(person.units.values(), key=unit_order)
    first_key = sorted(person.user_keys)[0][1]
    known_lasts = [lasts[user] for user in person.user_keys if user in lasts]
    return {
        "key": person.key,
        "name": person.names.get("jira") or person.names.get("smartsheet") or first_key,
        "email": person.emails.get("jira") or person.emails.get("smartsheet") or "",
        "tools": [tool for tool in TOOLS if tool in person.tools],
        "unit_count": len(units),
        **jira_task_view(person),
        "activity": len(person.items),
        "activity_jira": person.items_of("jira"),
        "activity_smartsheet": person.items_of("smartsheet"),
        "active_days": len(person.day_items),
        "last_activity_day": max(known_lasts).isoformat() if known_lasts else None,
        "daily": [len(person.day_items.get(p.start + timedelta(days=n), ())) for n in range(p.days)],
        "units": [unit.view() for unit in units],
    }


def is_listed(person: PersonWork, view: dict) -> bool:
    return bool(person.account_tools) or bool(view["task_total"]) or view["activity"] > 0


def summary_view(people: list[dict], tools: tuple[str, ...]) -> dict:
    counts = {"people_total": len(people), "people_active": sum(1 for found in people if found["activity"] > 0)}
    if "jira" not in tools:
        return {**counts, "task_total": None, "done_total": None, "rate": None, "overdue": None}
    task_total = sum(found["task_total"] or 0 for found in people)
    done_total = sum(found["done"] or 0 for found in people)
    return {
        **counts,
        "task_total": task_total,
        "done_total": done_total,
        "rate": rate(done_total, task_total),
        "overdue": sum(found["overdue"] or 0 for found in people),
    }


def build(p: Period, tool: str = "all") -> dict:
    if tool not in TOOL_CHOICES:
        raise InvalidTool(tool)
    tools = TOOLS if tool == "all" else (tool,)
    listed = {each: period_accounts(each, p)[0] for each in tools}
    rows = period_rows(p, tools)
    jira = jira_tasks(p) if "jira" in tools else []
    keys = defaultdict(set)
    for each in tools:
        keys[each].update(listed[each])
    for row_tool, user_key, *_ in rows:
        keys[row_tool].add(user_key)
    keys["jira"].update(account_id for account_id, *_ in jira)
    people = People()
    people.load(keys, listed)
    names = alive_units(tools)
    add_jira_tasks(people, jira, names, p.today)
    add_activity(people, rows, names)
    lasts = last_days(people)
    pairs = [(person, person_view(person, p, lasts)) for person in people.people.values()]
    views = [view for person, view in pairs if is_listed(person, view)]
    views.sort(key=lambda view: (-view["activity"], view["name"], view["key"]))
    return {"summary": summary_view(views, tools), "people": views}
