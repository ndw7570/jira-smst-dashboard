from datetime import UTC, date, datetime, timedelta

from django.db.models import Exists, Min, OuterRef, Q, QuerySet

from usage.models import AccountDay, AccountEvent, Activity, JiraUser, SsUser
from usage.services import accounts
from usage.services.period import Period
from usage.services.tool_summary import ToolFacts

NOTE_BEFORE_SAVED = "계정 목록 저장 전"
NOTE_NO_HISTORY = "활동 기록 수집 전"
TOTAL_FIELDS = ("target", "reclaimed", "new", "remaining")
KIND = AccountEvent.Kind
REASON = AccountEvent.Reason
LEAVE_REASONS = (REASON.INACTIVE, REASON.UNASSIGNED, REASON.DECLINED, REASON.OTHER)


def blank(remaining: int, note: str) -> dict:
    return {
        "target": None, "reclaimed": None, "new": None, "remaining": remaining, "note": note,
        "reclaimed_list": [], "new_list": [],
    }


def iso_day(day: date | None) -> str | None:
    return day.isoformat() if day else None


def iso_utc(moment: datetime | None) -> str | None:
    return moment.astimezone(UTC).isoformat().replace("+00:00", "Z") if moment else None


def people(tool: str, keys: set[str]) -> dict[str, tuple[str, str]]:
    if tool == "jira":
        rows = JiraUser.objects.filter(account_id__in=keys).values_list("account_id", "display_name", "email")
    else:
        rows = SsUser.objects.filter(email__in=keys).values_list("email", "name", "email")
    return {key: (name or key, (email or "").lower()) for key, name, email in rows}


def leaving(events: QuerySet) -> QuerySet:
    kept = Exists(AccountDay.objects.filter(day=OuterRef("day"), tool=OuterRef("tool"), user_key=OuterRef("user_key")))
    return events.annotate(kept=kept).filter(
        Q(kind=KIND.REMOVED)
        | Q(kind=KIND.CHANGED, reason__in=LEAVE_REASONS)
        | Q(kind=KIND.CHANGED, reason=REASON.SEAT_CHANGED, kept=False)
    )


def entering(events: QuerySet) -> QuerySet:
    return events.filter(Q(kind=KIND.ADDED) | Q(kind=KIND.CHANGED, reason=REASON.REACTIVATED))


def latest_by_key(events: QuerySet) -> dict[str, AccountEvent]:
    return {event.user_key: event for event in events.order_by("day", "id")}


def actor_names(events: list[AccountEvent]) -> dict[str, str]:
    keys = {event.actor_key for event in events if event.actor_key and event.tool == "jira"}
    return {key: name for key, (name, _) in people("jira", keys).items()} if keys else {}


def by_day_then_name(entry: dict) -> tuple:
    return entry["day"] is None, entry["day"] or "", entry["name"]


def tool_reclaim(tool: str, p: Period, facts: ToolFacts) -> dict:
    accounts.check_tool(tool)
    remaining = len(facts.accounts - facts.used_keys)
    first_saved = AccountDay.objects.filter(tool=tool).aggregate(first=Min("day"))["first"]
    if first_saved is None:
        return blank(remaining, NOTE_BEFORE_SAVED)
    history = accounts.history_from(tool)
    if history is None:
        return blank(remaining, NOTE_NO_HISTORY)
    compare = accounts.list_on(tool, p.prev_end, p.today)
    if compare is None or history > p.prev_start:
        shown_from = max(first_saved + timedelta(days=1), history + timedelta(days=p.days))
        return blank(remaining, f"이 길이({p.days}일)는 시작일 {shown_from.isoformat()} 부터 표시")
    compare_day, compare_keys = compare

    prev_active = set(
        Activity.objects.filter(tool=tool, day__gte=p.prev_start, day__lte=p.prev_end)
        .values_list("user_key", flat=True).distinct()
    )
    target = compare_keys - prev_active
    reclaimed = target - facts.accounts
    new = facts.accounts - compare_keys
    names = people(tool, reclaimed | new)
    window = AccountEvent.objects.filter(tool=tool, day__gt=compare_day, day__lte=p.end)
    left = latest_by_key(window.filter(user_key__in=reclaimed).filter(
        Q(kind=KIND.REMOVED) | Q(kind=KIND.CHANGED, reason__in=(*LEAVE_REASONS, REASON.SEAT_CHANGED))
    ))
    entered = latest_by_key(entering(window.filter(user_key__in=new)))
    actors = actor_names(list(left.values()))

    reclaimed_list = []
    for key in reclaimed:
        name, email = names.get(key, (key, ""))
        event = left.get(key)
        reclaimed_list.append({
            "name": name,
            "email": email,
            "day": iso_day(event.day) if event else None,
            "prev_day": iso_day(event.prev_day) if event else None,
            "kind": event.kind if event else None,
            "reason": event.reason if event else None,
            "changed_at": iso_utc(event.changed_at) if event else None,
            "detail": event.detail if event else None,
            "source": event.source if event else None,
            "actor": actors.get(event.actor_key, event.actor_key) if event and event.actor_key else None,
            "last": iso_day(facts.last_by_key.get(key)),
        })
    new_list = []
    for key in new:
        name, email = names.get(key, (key, ""))
        event = entered.get(key)
        new_list.append({"name": name, "email": email, "day": iso_day(event.day) if event else None})

    return {
        "target": len(target),
        "reclaimed": len(reclaimed),
        "new": len(new),
        "remaining": remaining,
        "note": f"{compare_day:%m-%d} 목록과 비교" if compare_day != p.prev_end else None,
        "reclaimed_list": sorted(reclaimed_list, key=by_day_then_name),
        "new_list": sorted(new_list, key=by_day_then_name),
    }


def reclaim_total(tools: dict[str, dict | None]) -> dict:
    reclaims = [tool["reclaim"] if tool is not None else None for tool in tools.values()]
    return {
        field: None if any(r is None or r[field] is None for r in reclaims) else sum(r[field] for r in reclaims)
        for field in TOTAL_FIELDS
    }
