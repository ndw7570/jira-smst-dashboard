from collections import defaultdict
from dataclasses import dataclass, field
from datetime import date, datetime, time, timedelta
from decimal import ROUND_HALF_UP, Decimal
from zoneinfo import ZoneInfo

from django.db.models import Max, Q

from usage.models import Activity, JiraIssue, JiraProject, JiraUser, SsSheet, SsSheetPerson, SsUser
from usage.services.judge import person_key
from usage.services.period import Period

KST = ZoneInfo("Asia/Seoul")
TOOLS = ("jira", "smartsheet")
TOOL_CHOICES = ("all", *TOOLS)
UNIT_PREFIX = {"jira": "j", "smartsheet": "s"}
JIRA_STAGES = {"new": "todo", "indeterminate": "doing", "done": "done"}
APP_ACCOUNT = "app"


class InvalidTool(ValueError):
    pass


def rate(done: int, total: int) -> int | None:
    if not total:
        return None
    return int((Decimal(done) * 100 / Decimal(total)).quantize(Decimal("1"), ROUND_HALF_UP))


@dataclass
class UnitWork:
    tool: str
    unit_id: int
    name: str
    todo: int = 0
    doing: int = 0
    done: int = 0
    overdue: int | None = None
    activity: int = 0

    @property
    def task_total(self) -> int:
        return self.todo + self.doing + self.done

    def view(self) -> dict:
        return {
            "tool": self.tool,
            "id": f"{UNIT_PREFIX[self.tool]}:{self.unit_id}",
            "name": self.name,
            "task_total": self.task_total,
            "todo": self.todo,
            "doing": self.doing,
            "done": self.done,
            "rate": rate(self.done, self.task_total),
            "overdue": self.overdue,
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


class People:
    def __init__(self):
        self.by_user: dict[tuple[str, str], PersonWork | None] = {}
        self.people: dict[str, PersonWork] = {}

    def load(self, keys: dict[str, set[str]]) -> None:
        jira_keys = keys.get("jira", set())
        jira_users = {
            account_id: (name, (email or "").lower(), account_type)
            for account_id, name, email, account_type in JiraUser.objects.filter(account_id__in=jira_keys)
            .values_list("account_id", "display_name", "email", "account_type")
        }
        for account_id in sorted(jira_keys):
            name, email, account_type = jira_users.get(account_id, ("", "", ""))
            if account_type == APP_ACCOUNT:
                self.by_user[("jira", account_id)] = None
                continue
            self.join("jira", account_id, name, email)
        ss_keys = keys.get("smartsheet", set())
        ss_names = dict(SsUser.objects.filter(email__in=ss_keys).values_list("email", "name"))
        for email in sorted(ss_keys):
            self.join("smartsheet", email, ss_names.get(email) or "", email.lower())

    def join(self, tool: str, user_key: str, name: str, email: str) -> None:
        group_key = person_key(email, name) or f"u:{user_key}"
        found = self.people.setdefault(group_key, PersonWork(group_key))
        found.user_keys.add((tool, user_key))
        if name and tool not in found.names:
            found.names[tool] = name
        if email and tool not in found.emails:
            found.emails[tool] = email
        self.by_user[(tool, user_key)] = found

    def of(self, tool: str, user_key: str) -> PersonWork | None:
        return self.by_user.get((tool, user_key))


def kst_start(day: date) -> datetime:
    return datetime.combine(day, time.min, tzinfo=KST)


def alive_units(tools: tuple[str, ...]) -> dict[tuple[str, int], str]:
    found = {}
    if "jira" in tools:
        for unit_id, key, name in JiraProject.objects.filter(is_deleted=False).values_list("id", "key", "name"):
            found[("jira", unit_id)] = name or key
    if "smartsheet" in tools:
        for unit_id, name in SsSheet.objects.filter(is_deleted=False).values_list("id", "name"):
            found[("smartsheet", unit_id)] = name
    return found


def period_rows(p: Period, tools: tuple[str, ...]) -> list[tuple]:
    return list(
        Activity.objects.filter(tool__in=tools, day__gte=p.start, day__lte=p.end)
        .order_by("day", "id").values_list("tool", "user_key", "unit_id", "item_id", "day")
    )


def jira_tasks(p: Period) -> list[tuple]:
    done_in_period = Q(
        status_category="done",
        status_changed_at__gte=kst_start(p.start),
        status_changed_at__lt=kst_start(p.end + timedelta(days=1)),
    )
    return list(
        JiraIssue.objects.filter(is_deleted=False, is_subtask=False, assignee__isnull=False)
        .filter(~Q(status_category="done") | done_in_period)
        .values_list("assignee_id", "project_id", "status_category", "due_date")
    )


def sheet_tasks() -> list[tuple]:
    return list(
        SsSheetPerson.objects.filter(sheet__is_deleted=False)
        .values_list("email", "sheet_id", "row_total", "done_total", "doing_total", "overdue_total")
    )


def unit_of(person: PersonWork, tool: str, unit_id: int, names: dict) -> UnitWork:
    unit = person.units.get((tool, unit_id))
    if unit is None:
        unit = UnitWork(tool, unit_id, names[(tool, unit_id)], overdue=0 if tool == "jira" else None)
        person.units[(tool, unit_id)] = unit
    return unit


def add_jira_tasks(people: People, tasks: list[tuple], names: dict, today: date) -> None:
    for account_id, project_id, category, due in tasks:
        person = people.of("jira", account_id)
        if person is None or ("jira", project_id) not in names:
            continue
        unit = unit_of(person, "jira", project_id, names)
        stage = JIRA_STAGES.get(category, "doing")
        setattr(unit, stage, getattr(unit, stage) + 1)
        if stage != "done" and due is not None and due < today:
            unit.overdue += 1
        person.tools.add("jira")


def add_sheet_tasks(people: People, tasks: list[tuple], names: dict) -> None:
    for email, sheet_id, row_total, done_total, doing_total, overdue_total in tasks:
        person = people.of("smartsheet", email)
        if person is None or ("smartsheet", sheet_id) not in names:
            continue
        unit = unit_of(person, "smartsheet", sheet_id, names)
        unit.done += done_total
        unit.doing += doing_total
        unit.todo += row_total - done_total - doing_total
        unit.overdue = overdue_total
        person.tools.add("smartsheet")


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


def overdue_sum(units: list[UnitWork]) -> int | None:
    values = [unit.overdue for unit in units if unit.overdue is not None]
    return sum(values) if values else None


def person_view(person: PersonWork, p: Period, lasts: dict) -> dict:
    units = sorted(person.units.values(), key=lambda unit: (-unit.activity, -unit.task_total, unit.name, unit.unit_id))
    first_key = sorted(person.user_keys)[0][1]
    done = sum(unit.done for unit in units)
    task_total = sum(unit.task_total for unit in units)
    known_lasts = [lasts[user] for user in person.user_keys if user in lasts]
    return {
        "key": person.key,
        "name": person.names.get("jira") or person.names.get("smartsheet") or first_key,
        "email": person.emails.get("jira") or person.emails.get("smartsheet") or "",
        "tools": [tool for tool in TOOLS if tool in person.tools],
        "unit_count": len(units),
        "task_total": task_total,
        "todo": sum(unit.todo for unit in units),
        "doing": sum(unit.doing for unit in units),
        "done": done,
        "rate": rate(done, task_total),
        "overdue": overdue_sum(units),
        "activity": len(person.items),
        "active_days": len(person.day_items),
        "last_activity_day": max(known_lasts).isoformat() if known_lasts else None,
        "daily": [len(person.day_items.get(p.start + timedelta(days=n), ())) for n in range(p.days)],
        "units": [unit.view() for unit in units],
    }


def summary_view(people: list[dict]) -> dict:
    task_total = sum(found["task_total"] for found in people)
    done_total = sum(found["done"] for found in people)
    return {
        "people_active": sum(1 for found in people if found["activity"] > 0),
        "task_total": task_total,
        "done_total": done_total,
        "rate": rate(done_total, task_total),
        "overdue": sum(found["overdue"] or 0 for found in people),
    }


def build(p: Period, tool: str = "all") -> dict:
    if tool not in TOOL_CHOICES:
        raise InvalidTool(tool)
    tools = TOOLS if tool == "all" else (tool,)
    rows = period_rows(p, tools)
    jira = jira_tasks(p) if "jira" in tools else []
    sheets = sheet_tasks() if "smartsheet" in tools else []
    keys = defaultdict(set)
    for row_tool, user_key, *_ in rows:
        keys[row_tool].add(user_key)
    keys["jira"].update(account_id for account_id, *_ in jira)
    keys["smartsheet"].update(email for email, *_ in sheets)
    people = People()
    people.load(keys)
    names = alive_units(tools)
    add_jira_tasks(people, jira, names, p.today)
    add_sheet_tasks(people, sheets, names)
    add_activity(people, rows, names)
    lasts = last_days(people)
    views = [person_view(person, p, lasts) for person in people.people.values()]
    views = [view for view in views if view["task_total"] or view["activity"]]
    views.sort(key=lambda view: (-view["activity"], view["name"], view["key"]))
    return {
        "summary": summary_view(views),
        "people": views,
        "ss_sheets_without_assignee": SsSheet.objects.filter(is_deleted=False, has_assignee_col=False).count(),
    }
