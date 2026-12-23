from datetime import date, timedelta

from usage.models import AccountDay, AccountEvent, Activity
from usage.services import accounts, reclaim

TV_DAYS = 30
MONTHS = 6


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


def month_keys(tool: str, today: date) -> list[tuple[str, date, date, frozenset[str] | None]]:
    return [(f"{first:%Y-%m}", first, end, month_list(tool, first, end, today)) for first, end in month_ends(today)]


def seat_months(keys_by_month: list[tuple[str, date, date, frozenset[str] | None]]) -> list[dict]:
    return [{"month": month, "value": None if keys is None else len(keys)} for month, _, _, keys in keys_by_month]


def month_series(tool: str, today: date) -> dict:
    keys_by_month = month_keys(tool, today)
    unused, reclaimed = [], []
    for month, first, end, keys in keys_by_month:
        if keys is None:
            unused.append({"month": month, "value": None})
        else:
            active = set(
                Activity.objects.filter(
                    tool=tool, user_key__in=keys, day__gte=end - timedelta(days=TV_DAYS - 1), day__lte=end,
                ).values_list("user_key", flat=True).distinct()
            )
            unused.append({"month": month, "value": len(keys - active)})
        left = reclaim.leaving(AccountEvent.objects.filter(tool=tool, day__gte=first, day__lte=end)).count()
        reclaimed.append({"month": month, "value": left})
    return {"seat_months": seat_months(keys_by_month), "unused_months": unused, "reclaimed_months": reclaimed}
