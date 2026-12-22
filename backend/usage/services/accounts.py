from datetime import date, datetime, time, timedelta

from django.conf import settings
from django.db import transaction
from django.db.models import Min

from usage.models import AccountDay, AccountEvent, CollectRun, JiraAudit, JiraUser, SsUser
from usage.services import account_state
from usage.services.api_time import KST, kst_day

USERS_FALLBACK = "users 권한 없음, 대체 사용"
SS_SEATS = ("MEMBER", "PROVISIONAL_MEMBER")
SS_STATUSES = ("ACTIVE", "PENDING")
REASON = AccountEvent.Reason
KIND = AccountEvent.Kind
SOURCE = AccountEvent.Source
USER_CREATED = "User created"


def check_tool(tool: str) -> None:
    if tool not in ("jira", "smartsheet"):
        raise ValueError(f"알 수 없는 도구입니다: {tool}")


def plan_users_known() -> bool:
    return (
        CollectRun.objects.filter(tool="smartsheet", kind="full", status="ok")
        .exclude(error=USERS_FALLBACK)
        .exists()
    )


def account_list(tool: str, ss_plan_known: bool | None = None) -> set[str]:
    check_tool(tool)
    if tool == "jira":
        return set(
            JiraUser.objects.filter(
                assignable=True, account_type="atlassian", active=True, is_deleted=False,
            ).values_list("account_id", flat=True)
        )
    users = SsUser.objects.filter(is_deleted=False)
    known = plan_users_known() if ss_plan_known is None else ss_plan_known
    if known:
        users = users.filter(seat_type__in=SS_SEATS, status__in=SS_STATUSES)
    return set(users.values_list("email", flat=True))


def list_on(tool: str, day: date, today: date) -> tuple[date, frozenset[str]] | None:
    check_tool(tool)
    if day == today:
        return today, frozenset(account_list(tool))
    saved_day = AccountDay.objects.filter(tool=tool, day__lte=day).order_by("-day").values_list("day", flat=True).first()
    if saved_day is None:
        return None
    keys = AccountDay.objects.filter(tool=tool, day=saved_day).values_list("user_key", flat=True)
    return saved_day, frozenset(keys)


def history_from(tool: str) -> date | None:
    check_tool(tool)
    first = CollectRun.objects.filter(tool=tool, kind="full", status="ok").aggregate(first=Min("started_at"))["first"]
    if first is None:
        return None
    return kst_day(first) - timedelta(days=settings.ACTIVITY_BACKFILL_DAYS)


def jira_reason(user: JiraUser | None) -> tuple[str, datetime | None]:
    if user is None or user.is_deleted:
        return REASON.DELETED, None
    if not user.active:
        return REASON.INACTIVE, None
    if not user.assignable:
        return REASON.UNASSIGNED, None
    return REASON.OTHER, None


def smartsheet_reason(user: SsUser | None) -> tuple[str, datetime | None]:
    if user is None or user.is_deleted or (user.seat_type is None and user.status is None):
        return REASON.DELETED, None
    if user.status == "DEACTIVATED":
        return REASON.INACTIVE, None
    if user.status == "DECLINED":
        return REASON.DECLINED, None
    if user.seat_type not in SS_SEATS:
        return REASON.SEAT_CHANGED, user.seat_changed_at
    return REASON.OTHER, None


def removed_reasons(tool: str, user_keys: set[str]) -> dict[str, tuple[str, datetime | None]]:
    check_tool(tool)
    if tool == "jira":
        users = {u.account_id: u for u in JiraUser.objects.filter(account_id__in=user_keys)}
        return {key: jira_reason(users.get(key)) for key in user_keys}
    users = {u.email: u for u in SsUser.objects.filter(email__in=user_keys)}
    return {key: smartsheet_reason(users.get(key)) for key in user_keys}


def removed_reason(tool: str, user_key: str) -> tuple[str, datetime | None]:
    return removed_reasons(tool, {user_key})[user_key]


def listing_run_start(previous_day: date, now: datetime) -> datetime | None:
    day_start = datetime.combine(previous_day, time.min, tzinfo=KST)
    return (
        CollectRun.objects.filter(
            tool="smartsheet", kind="full", status="ok",
            started_at__gte=day_start, started_at__lt=min(day_start + timedelta(days=1), now),
        )
        .exclude(error=USERS_FALLBACK)
        .order_by("-started_at")
        .values_list("started_at", flat=True)
        .first()
    )


def changed_keys(tool: str, kept: set[str], previous_day: date, now: datetime) -> dict[str, datetime]:
    if tool != "smartsheet" or not kept:
        return {}
    rows = SsUser.objects.filter(email__in=kept, seat_changed_at__isnull=False).values_list("email", "seat_changed_at")
    since = listing_run_start(previous_day, now)
    if since is None:
        return {key: moment for key, moment in rows if previous_day < kst_day(moment) <= kst_day(now)}
    return {key: moment for key, moment in rows if since < moment <= now}


def ever_listed(tool: str, keys: set[str], before: date) -> set[str]:
    if not keys:
        return set()
    return set(
        AccountDay.objects.filter(tool=tool, day__lt=before, user_key__in=keys).values_list("user_key", flat=True)
    )


def created_times(tool: str, keys: set[str]) -> dict[str, datetime]:
    if tool != "jira" or not keys:
        return {}
    rows = (
        JiraAudit.objects.filter(summary=USER_CREATED, object_id__in=keys)
        .order_by("created").values_list("object_id", "created")
    )
    found = {}
    for key, created in rows:
        found.setdefault(key, created)
    return found


def lifecycle_events(
    tool: str, today: date, previous_day: date, previous: set[str], current: set[str], now: datetime,
) -> list[AccountEvent]:
    def event(key, kind, reason=None, changed_at=None):
        return AccountEvent(
            day=today, tool=tool, user_key=key, kind=kind, prev_day=previous_day, reason=reason, changed_at=changed_at,
        )

    entered = current - previous
    seen_before = ever_listed(tool, entered, today)
    created = created_times(tool, entered - seen_before)
    events = [
        event(key, KIND.CHANGED, REASON.REACTIVATED)
        if key in seen_before
        else event(key, KIND.ADDED, None, created.get(key))
        for key in sorted(entered)
    ]
    left = previous - current
    reasons = removed_reasons(tool, left) if left else {}
    for key in sorted(left):
        reason, changed_at = reasons[key]
        events.append(event(key, KIND.REMOVED if reason == REASON.DELETED else KIND.CHANGED, reason, changed_at))
    seat = changed_keys(tool, current & previous, previous_day, now)
    events += [event(key, KIND.CHANGED, REASON.SEAT_CHANGED, seat[key]) for key in sorted(seat)]
    return events


def permission_events(
    tool: str, today: date, previous_day: date, states: dict[str, dict] | None, taken: set[str],
    group_names: dict[int, str],
) -> list[AccountEvent]:
    if states is None:
        return []
    changes = account_state.permission_changes(tool, account_state.previous_states(tool, today), states, group_names)
    audited = set(
        AccountEvent.objects.filter(tool=tool, day=today, source=SOURCE.AUDIT).values_list("user_key", flat=True)
    )
    return [
        AccountEvent(
            day=today, tool=tool, user_key=key, kind=KIND.CHANGED, prev_day=previous_day,
            reason=REASON.PERMISSION, detail=detail,
        )
        for key, detail in changes.items()
        if key not in taken and key not in audited
    ]


def write_day(
    tool: str, now: datetime, ss_plan_known: bool | None = None, states: dict[str, dict] | None = None,
    group_names: dict[int, str] | None = None,
) -> None:
    check_tool(tool)
    today = kst_day(now)
    current = account_list(tool, ss_plan_known)
    if states is None and tool == "jira":
        states = account_state.jira_states()
    with transaction.atomic():
        AccountDay.objects.filter(tool=tool, day=today).delete()
        AccountEvent.objects.filter(tool=tool, day=today, source=SOURCE.SNAPSHOT).delete()
        previous_day = (
            AccountDay.objects.filter(tool=tool, day__lt=today).order_by("-day").values_list("day", flat=True).first()
        )
        AccountDay.objects.bulk_create([AccountDay(day=today, tool=tool, user_key=key) for key in sorted(current)])
        if previous_day is not None:
            previous = set(AccountDay.objects.filter(tool=tool, day=previous_day).values_list("user_key", flat=True))
            events = lifecycle_events(tool, today, previous_day, previous, current, now)
            taken = {event.user_key for event in events}
            AccountEvent.objects.filter(tool=tool, day=today, source=SOURCE.AUDIT, user_key__in=taken).delete()
            events += permission_events(tool, today, previous_day, states, taken, group_names or {})
            AccountEvent.objects.bulk_create(events)
        if states is not None:
            account_state.save_states(tool, today, states)
