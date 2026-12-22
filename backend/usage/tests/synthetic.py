import random
from dataclasses import dataclass, field
from datetime import date, datetime, time, timedelta

from django.conf import settings
from django.db import transaction

from usage.models import (
    AccountDay, AccountEvent, Activity, CollectRun, JiraIssue, JiraProject, JiraUser, SsRow, SsSheet, SsUser,
    SsWorkspace,
)
from usage.services import accounts
from usage.services.api_time import KST

SEED = 20261221
YEAR = 365
JIRA_ACCOUNTS = 115
SS_ACCOUNTS = 45
TICKETS = 4000
ROWS = 2500
ACTIVITY_LINES = 30000
JIRA_LINES = 19000
EMPTY_OFFSETS = (77, 76, 75, 74, 200, 150, 20)
CHANGE_OFFSETS = (330, 300, 270, 240, 210, 180, 160, 130, 110, 90, 73, 60, 50, 45, 30, 25, 15, 8, 3, 0)
JIRA_JOIN_OFFSETS = (300, 240, 180, 130, 90, 73, 50, 30, 15, 8, 3, 0)
JIRA_LEAVE_OFFSETS = (330, 270, 210, 160, 110, 73, 60, 45, 25, 3)
REJOIN = (160, 90)
SS_JOIN_OFFSETS = (240, 90, 25, 8, 0)
SS_LEAVE_OFFSETS = (300, 180, 73, 45, 15, 3)
SS_CHANGED_OFFSETS = (250, 120, 70, 28, 2)
PAIRS = 30
JIRA_OUTSIDERS = 3
SS_OUTSIDERS = 2
ALIVE_SPACES = 22
QUIET_SPACES = 4
DELETED_SPACES = 2
WORKSPACES = 5
WORKSPACE_SHEETS = 36
QUIET_SHEETS = 6
OTHER_SHEETS = 3
SPLIT_TICKETS = 10
IDLE_ACCOUNTS = 12
OLD_ONLY_ACCOUNTS = 5
OLD_ONLY_BEFORE = 120
FORMER_QUIET_BEFORE_LEAVE = 40
FILL_MISSING_OFFSETS = (5, 40, 100)
JIRA_STATUSES = ("new", "indeterminate", "done", "undefined")
SS_STATUSES = ("완료", "진행 중", "할 일", "보류", None, "검토 대기")
SS_SEATS = ("MEMBER", "PROVISIONAL_MEMBER")
SS_LIVE = ("ACTIVE", "PENDING")


@dataclass
class Member:
    key: str
    spans: list[tuple[int, int | None]]
    active_from: int = YEAR - 1
    active_to: int = 0
    weight: int = 1

    def listed(self, offset: int) -> bool:
        return any(start >= offset and (end is None or offset > end) for start, end in self.spans)


@dataclass
class Synthetic:
    today: date
    jira: list[Member] = field(default_factory=list)
    smartsheet: list[Member] = field(default_factory=list)

    def day(self, offset: int) -> date:
        return self.today - timedelta(days=offset)

    def periods(self) -> dict[str, tuple[date, date]]:
        return big_periods(self.today)


def big_periods(today: date) -> dict[str, tuple[date, date]]:
    past_end = today - timedelta(days=44)
    return {
        "최근 7일": (today - timedelta(days=6), today),
        "최근 30일": (today - timedelta(days=29), today),
        "과거 30일": (past_end - timedelta(days=29), past_end),
        "오늘": (today, today),
    }


def kst(day: date, hour: int = 9) -> datetime:
    return datetime.combine(day, time(hour), tzinfo=KST)


def person_name(prefix: str, n: int) -> str:
    return (f"가상{prefix}{n:03d}", f"Synth{prefix}{n:03d}", f"합성{prefix}{n:03d}")[n % 3]


def jira_users(rng: random.Random) -> list[Member]:
    first = YEAR - 1
    users, members = [], []
    joiners = dict(zip(range(JIRA_ACCOUNTS - len(JIRA_JOIN_OFFSETS), JIRA_ACCOUNTS), JIRA_JOIN_OFFSETS))
    rejoiner = JIRA_ACCOUNTS - len(JIRA_JOIN_OFFSETS) - 1
    for n in range(JIRA_ACCOUNTS):
        key = f"jc{n:03d}"
        email = f"p{n:03d}@synth.test" if n < PAIRS else f"j{n:03d}@synth.test"
        name = person_name("J", n)
        if n in (30, 31):
            email = "dup1@synth.test"
        if n in (32, 33):
            email, name = None, ("Synth Dup", "synth_dup")[n - 32]
        if n == 34:
            name = "_svc"
        users.append(JiraUser(account_id=key, display_name=name, email=email, account_type="atlassian",
                              active=True, assignable=True))
        spans = [(joiners.get(n, first), None)]
        if n == rejoiner:
            spans = [(first, REJOIN[0]), (REJOIN[1], None)]
        members.append(Member(key, spans, active_from=spans[0][0], weight=rng.randint(1, 6)))
    for n, leave in enumerate(JIRA_LEAVE_OFFSETS):
        key = f"jf{n:02d}"
        users.append(JiraUser(account_id=key, display_name=person_name("F", n), email=f"f{n:02d}@synth.test",
                              account_type="atlassian", active=n % 3 != 0, assignable=n % 3 != 1,
                              is_deleted=n % 3 == 2))
        members.append(Member(key, [(first, leave)], active_from=first,
                              active_to=min(leave + FORMER_QUIET_BEFORE_LEAVE, first), weight=2))
    for n in range(JIRA_OUTSIDERS):
        key = f"jo{n}"
        users.append(JiraUser(account_id=key, display_name=person_name("O", n), email=f"o{n}@synth.test",
                              account_type="atlassian", active=True, assignable=False))
        members.append(Member(key, [], active_from=first, weight=1))
    JiraUser.objects.bulk_create(users)
    shape_activity(rng, members[:JIRA_ACCOUNTS])
    return members


def ss_users(rng: random.Random) -> list[Member]:
    first = YEAR - 1
    users, members = [], []
    joiners = dict(zip(range(SS_ACCOUNTS - len(SS_JOIN_OFFSETS), SS_ACCOUNTS), SS_JOIN_OFFSETS))
    for n in range(SS_ACCOUNTS):
        key = f"p{n:03d}@synth.test" if n < PAIRS else f"s{n:03d}@synth.test"
        if n == 30:
            key = "Dup3@synth.test"
        if n == 31:
            key = "dup3@synth.test"
        users.append(SsUser(email=key, name=person_name("S", n), seat_type=SS_SEATS[n % 7 == 0],
                            status=SS_LIVE[n % 11 == 0]))
        start = joiners.get(n, first)
        members.append(Member(key, [(start, None)], active_from=start, weight=rng.randint(1, 4)))
    former_states = (
        {"status": "DEACTIVATED"},
        {"seat_type": "VIEWER"},
        {"status": "DECLINED"},
        {"is_deleted": True},
        {"seat_type": None, "status": None},
        {"status": "DEACTIVATED"},
    )
    for n, (leave, state) in enumerate(zip(SS_LEAVE_OFFSETS, former_states)):
        key = f"sf{n:02d}@synth.test"
        values = {"seat_type": "MEMBER", "status": "ACTIVE", **state}
        users.append(SsUser(email=key, name=person_name("G", n), **values))
        members.append(Member(key, [(first, leave)], active_from=first,
                              active_to=min(leave + FORMER_QUIET_BEFORE_LEAVE, first), weight=2))
    for n in range(SS_OUTSIDERS):
        key = f"so{n}@synth.test"
        users.append(SsUser(email=key, name=person_name("Q", n), seat_type="VIEWER", status="ACTIVE"))
        members.append(Member(key, [], active_from=first, weight=1))
    SsUser.objects.bulk_create(users)
    shape_activity(rng, members[:SS_ACCOUNTS])
    return members


def shape_activity(rng: random.Random, current: list[Member]) -> None:
    idle_count = IDLE_ACCOUNTS * len(current) // JIRA_ACCOUNTS
    old_count = OLD_ONLY_ACCOUNTS * len(current) // JIRA_ACCOUNTS
    whole_year = [m for m in current if m.spans == [(YEAR - 1, None)]]
    picked = rng.sample(whole_year, idle_count + old_count)
    for member in picked[:idle_count]:
        member.weight = 0
    for member in picked[idle_count:]:
        member.active_to = OLD_ONLY_BEFORE


def seat_change_dates(synthetic: Synthetic) -> None:
    viewers = SsUser.objects.filter(email__startswith="sf", seat_type="VIEWER")
    for user in viewers:
        member = next(m for m in synthetic.smartsheet if m.key == user.email)
        user.seat_changed_at = kst(synthetic.day(member.spans[0][1]), 2)
        user.save(update_fields=["seat_changed_at"])


def structure(rng: random.Random, today: date) -> tuple[list[tuple[int, int]], list[tuple[int, int]]]:
    moment = kst(today, 1)
    projects = [
        JiraProject(id=1001 + n, key=f"SYN{n:02d}", name=f"합성 스페이스 {n:02d}",
                    is_deleted=n >= ALIVE_SPACES + QUIET_SPACES)
        for n in range(ALIVE_SPACES + QUIET_SPACES + DELETED_SPACES)
    ]
    JiraProject.objects.bulk_create(projects)
    issues = []
    for n in range(TICKETS):
        project = projects[n % len(projects)]
        issues.append(JiraIssue(
            id=10001 + n, project=project, updated_at=moment, created_at=moment,
            status_category=rng.choice(JIRA_STATUSES), is_deleted=rng.random() < 0.03,
        ))
    JiraIssue.objects.bulk_create(issues, batch_size=2000)
    quiet_projects = {p.id for p in projects[ALIVE_SPACES:ALIVE_SPACES + QUIET_SPACES]}
    jira_items = [(issue.id, issue.project_id) for issue in issues if issue.project_id not in quiet_projects]

    workspaces = SsWorkspace.objects.bulk_create(
        [SsWorkspace(id=2001 + n, name=f"합성 워크스페이스 {n}") for n in range(WORKSPACES)]
    )
    sheets = [
        SsSheet(id=3001 + n, name=f"합성 시트 {n:02d}", workspace=workspaces[n % WORKSPACES])
        for n in range(WORKSPACE_SHEETS)
    ] + [SsSheet(id=3101 + n, name=f"합성 기타 시트 {n}", workspace=None) for n in range(OTHER_SHEETS)]
    SsSheet.objects.bulk_create(sheets)
    quiet_sheets = {sheet.id for sheet in sheets[WORKSPACE_SHEETS - QUIET_SHEETS:WORKSPACE_SHEETS]}
    rows = [
        SsRow(id=50001 + n, sheet=sheets[n % len(sheets)], modified_at=moment, status=rng.choice(SS_STATUSES),
              is_deleted=rng.random() < 0.03, is_risk=n % 125 == 0,
              risk_title=f"합성 리스크 {n}" if n % 125 == 0 else None)
        for n in range(ROWS)
    ]
    SsRow.objects.bulk_create(rows, batch_size=2000)
    ss_items = [(row.id, row.sheet_id) for row in rows if row.sheet_id not in quiet_sheets]
    return jira_items, ss_items


def saved_offsets() -> list[int]:
    return [offset for offset in range(YEAR - 1, -1, -1) if offset not in EMPTY_OFFSETS]


def account_days(synthetic: Synthetic) -> None:
    rows = [
        AccountDay(day=synthetic.day(offset), tool=tool, user_key=member.key)
        for tool, members in (("jira", synthetic.jira), ("smartsheet", synthetic.smartsheet))
        for offset in saved_offsets()
        for member in members if member.listed(offset)
    ]
    AccountDay.objects.bulk_create(rows, batch_size=10000)


def account_events(synthetic: Synthetic) -> None:
    events = []
    for tool, members in (("jira", synthetic.jira), ("smartsheet", synthetic.smartsheet)):
        offsets = saved_offsets()
        lists = {offset: {m.key for m in members if m.listed(offset)} for offset in offsets}
        removed_all = set().union(*(lists[a] - lists[b] for a, b in zip(offsets, offsets[1:])))
        reasons = accounts.removed_reasons(tool, removed_all) if removed_all else {}
        seen: set[str] = set(lists[offsets[0]]) if offsets else set()
        for previous, current in zip(offsets, offsets[1:]):
            day, prev_day = synthetic.day(current), synthetic.day(previous)
            for key in sorted(lists[previous] - lists[current]):
                reason, changed_at = reasons[key]
                kind = "removed" if reason == "deleted" else "changed"
                events.append(AccountEvent(day=day, tool=tool, user_key=key, kind=kind, prev_day=prev_day,
                                           reason=reason, changed_at=changed_at))
            for key in sorted(lists[current] - lists[previous]):
                back = key in seen
                events.append(AccountEvent(day=day, tool=tool, user_key=key, kind="changed" if back else "added",
                                           prev_day=prev_day, reason="reactivated" if back else None))
            seen |= lists[current]
            if tool == "smartsheet" and current in SS_CHANGED_OFFSETS:
                key = sorted(lists[previous] & lists[current])[SS_CHANGED_OFFSETS.index(current)]
                events.append(AccountEvent(day=day, tool=tool, user_key=key, kind="changed", prev_day=prev_day,
                                           reason="seat_changed", changed_at=kst(day, 2)))
    AccountEvent.objects.bulk_create(events)


def activity_days(member: Member) -> range:
    return range(member.active_to, member.active_from + 1)


def activity(rng: random.Random, synthetic: Synthetic, jira_items, ss_items) -> None:
    lines: dict[tuple[str, str, int, date], int] = {}
    plans = (("jira", synthetic.jira, jira_items, JIRA_LINES),
             ("smartsheet", synthetic.smartsheet, ss_items, ACTIVITY_LINES - JIRA_LINES - SPLIT_TICKETS))
    for tool, members, items, target in plans:
        actors = [m for m in members if m.weight > 0]
        weights = [m.weight for m in actors]
        goal = len(lines) + target
        while len(lines) < goal:
            member = rng.choices(actors, weights)[0]
            offset = rng.choice(activity_days(member))
            item, unit = rng.choice(items)
            lines.setdefault((tool, member.key, item, synthetic.day(offset)), unit)
    alive_projects = sorted({unit for _, unit in jira_items})
    jira_lines = [(key, unit) for key, unit in lines.items() if key[0] == "jira"]
    while len(lines) < ACTIVITY_LINES:
        (tool, user_key, item, day), unit = rng.choice(jira_lines)
        later = min(day + timedelta(days=rng.randint(1, 20)), synthetic.today)
        other = rng.choice([p for p in alive_projects if p != unit])
        lines.setdefault((tool, user_key, item, later), other)
    Activity.objects.bulk_create(
        [Activity(tool=tool, user_key=user_key, item_id=item, day=day, unit_id=unit)
         for (tool, user_key, item, day), unit in lines.items()],
        batch_size=5000,
    )


def collect_runs(today: date, now: datetime) -> None:
    first = today - timedelta(days=YEAR - 1)
    runs = [CollectRun(tool=tool, kind="full", status="ok", started_at=kst(first), finished_at=kst(first, 10))
            for tool in ("jira", "smartsheet")]
    history = first - timedelta(days=settings.ACTIVITY_BACKFILL_DAYS)
    missing = {today - timedelta(days=offset) for offset in FILL_MISSING_OFFSETS}
    day = history
    while day < today:
        if day not in missing:
            runs.append(CollectRun(tool="jira", kind="fill", status="ok", started_at=kst(today, 4),
                                   finished_at=kst(today, 4), fill_day=day))
        day += timedelta(days=1)
    runs += [CollectRun(tool=tool, kind="incremental", status="ok", started_at=now - timedelta(seconds=10),
                        finished_at=now - timedelta(seconds=5)) for tool in ("jira", "smartsheet")]
    CollectRun.objects.bulk_create(runs)


def build(today: date, now: datetime, seed: int = SEED) -> Synthetic:
    rng = random.Random(seed)
    with transaction.atomic():
        synthetic = Synthetic(today)
        synthetic.jira = jira_users(rng)
        synthetic.smartsheet = ss_users(rng)
        seat_change_dates(synthetic)
        jira_items, ss_items = structure(rng, today)
        collect_runs(today, now)
        account_days(synthetic)
        account_events(synthetic)
        activity(rng, synthetic, jira_items, ss_items)
    return synthetic
