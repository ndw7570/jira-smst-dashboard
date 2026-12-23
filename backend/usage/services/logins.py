from datetime import date, datetime, time, timedelta

from django.conf import settings
from django.db.models import Max
from django.db.models.functions import Lower

from usage.models import JiraUser, SsUser
from usage.services.api_time import KST, kst_day, to_ms
from usage.services.tv import mask
from users.models import LoginEvent

OK = LoginEvent.Result.OK
FAIL = LoginEvent.Result.FAIL
CARD_SIZE = 5
PAGE_SIZE = 20
SHOWN_ID_CHARS = 2
ID_MASK = "***"
EMAIL_MARK = "@"


def masked_id(login_id: str) -> str:
    return login_id[:SHOWN_ID_CHARS] + ID_MASK


def shown_id(login_id: str, known: bool) -> str:
    return login_id if known else masked_id(login_id)


def email_of(user) -> str:
    email = (user.email or "").strip()
    if not email and EMAIL_MARK in user.username:
        email = user.username
    return email.lower()


def directory_names(emails: set[str]) -> dict[str, str]:
    if not emails:
        return {}
    found = {}
    rows = SsUser.objects.annotate(key=Lower("email")).filter(key__in=emails).values_list("key", "name")
    found.update({key: name for key, name in rows if name})
    rows = JiraUser.objects.annotate(key=Lower("email")).filter(key__in=emails).values_list("key", "display_name")
    found.update({key: name for key, name in rows if name})
    return found


def real_names(events) -> dict[int, str | None]:
    users = {event.user_id: event.user for event in events if event.user_id is not None}
    emails = {user_id: email_of(user) for user_id, user in users.items()}
    directory = directory_names({email for email in emails.values() if email})
    return {
        user_id: (user.get_full_name().strip() or directory.get(emails[user_id]) or None)
        for user_id, user in users.items()
    }


def masked_name(names: dict[int, str | None], user_id: int | None) -> str | None:
    name = names.get(user_id) if user_id is not None else None
    return mask(name) if name else None


def ok_row(event: LoginEvent, names: dict) -> dict:
    return {
        "at": to_ms(event.at),
        "login_id": event.login_id,
        "name": masked_name(names, event.user_id),
        "ip": event.ip,
        "role": event.role,
        "method": event.method,
        "device": event.device,
        "temp_password": event.temp_password,
    }


def list_row(event: LoginEvent, names: dict) -> dict:
    known = event.user_id is not None
    return {
        **ok_row(event, names),
        "login_id": shown_id(event.login_id, known),
        "known": known,
        "result": event.result,
        "fail_reason": event.fail_reason,
        "user_agent": event.user_agent,
    }


def day_start(day: date) -> datetime:
    return datetime.combine(day, time.min, KST)


def fail_row(login_id: str, last_fail: datetime) -> dict:
    same_id = LoginEvent.objects.filter(login_id=login_id)
    last_ok = same_id.filter(result=OK).aggregate(at=Max("at"))["at"]
    fails = same_id.filter(result=FAIL)
    if last_ok is not None:
        fails = fails.filter(at__gt=last_ok)
    known = same_id.filter(user__isnull=False).exists()
    return {
        "login_id": shown_id(login_id, known),
        "known": known,
        "streak": fails.count(),
        "last_fail": to_ms(last_fail),
        "last_ok": to_ms(last_ok),
    }


def summary(now: datetime) -> dict:
    ok_events = list(LoginEvent.objects.filter(result=OK).select_related("user").order_by("-at", "-id")[:CARD_SIZE])
    names = real_names(ok_events)
    latest_fails = (
        LoginEvent.objects.filter(result=FAIL).values("login_id").annotate(last=Max("at"))
        .order_by("-last", "login_id")[:CARD_SIZE]
    )
    today = LoginEvent.objects.filter(at__gte=day_start(kst_day(now)), at__lte=now)
    return {
        "ok": [ok_row(event, names) for event in ok_events],
        "fail": [fail_row(group["login_id"], group["last"]) for group in latest_fails],
        "today": {"ok": today.filter(result=OK).count(), "fail": today.filter(result=FAIL).count()},
        "keep_days": settings.LOGIN_LOG_KEEP_DAYS,
    }


def page(result: str | None, login_id: str | None, start: date | None, end: date | None, number: int) -> dict:
    events = LoginEvent.objects.select_related("user").order_by("-at", "-id")
    if result:
        events = events.filter(result=result)
    if login_id:
        events = events.filter(login_id=login_id)
    if start is not None:
        events = events.filter(at__gte=day_start(start))
    if end is not None:
        events = events.filter(at__lt=day_start(end + timedelta(days=1)))
    first = (number - 1) * PAGE_SIZE
    found = list(events[first:first + PAGE_SIZE + 1])
    shown = found[:PAGE_SIZE]
    names = real_names(shown)
    return {
        "rows": [list_row(event, names) for event in shown],
        "page": number,
        "has_more": len(found) > PAGE_SIZE,
        "keep_days": settings.LOGIN_LOG_KEEP_DAYS,
    }


def tv_line(now: datetime) -> dict:
    last = LoginEvent.objects.filter(result=OK).select_related("user").order_by("-at", "-id").first()
    today = LoginEvent.objects.filter(at__gte=day_start(kst_day(now)), at__lte=now)
    counts = {"fail_today": today.filter(result=FAIL).count(), "ok_today": today.filter(result=OK).count()}
    if last is None:
        return {"last": None, **counts}
    names = real_names([last])
    return {
        "last": {"at": to_ms(last.at), "name": masked_name(names, last.user_id), "role": last.role},
        **counts,
    }
