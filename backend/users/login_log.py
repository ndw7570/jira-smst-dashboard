from datetime import timedelta

from django.conf import settings
from django.contrib.auth import get_user_model
from django.utils import timezone

from core.net import client_ip
from users import tier
from users.models import LoginEvent

Reason = LoginEvent.FailReason
Method = LoginEvent.Method

BROWSERS = (
    ("Edg/", "Edge"),
    ("OPR/", "Opera"),
    ("SamsungBrowser/", "Samsung"),
    ("CriOS/", "Chrome"),
    ("FxiOS/", "Firefox"),
    ("Firefox/", "Firefox"),
    ("Chrome/", "Chrome"),
    ("Safari/", "Safari"),
)
SYSTEMS = (
    ("iPhone", "iOS"),
    ("iPad", "iOS"),
    ("Android", "Android"),
    ("Windows", "Windows"),
    ("CrOS", "ChromeOS"),
    ("Macintosh", "macOS"),
    ("Linux", "Linux"),
)
UNKNOWN_DEVICE = "기타"
LOGIN_ID_SIZE = 150
IP_SIZE = 45
AGENT_SIZE = 300


def enabled() -> bool:
    return settings.LOGIN_LOG_KEEP_DAYS > 0


def first_match(agent: str, table) -> str | None:
    return next((label for marker, label in table if marker in agent), None)


def device_of(agent: str) -> str | None:
    if not agent:
        return None
    found = [part for part in (first_match(agent, BROWSERS), first_match(agent, SYSTEMS)) if part]
    return ", ".join(found) if found else UNKNOWN_DEVICE


def cut(text: str, size: int) -> str | None:
    return text[:size] or None


def typed_id(request, field: str) -> str:
    data = request.data if hasattr(request.data, "get") else {}
    value = data.get(field)
    return value if isinstance(value, str) else ""


def user_by_login_id(login_id: str):
    if not login_id:
        return None
    model = get_user_model()
    return model._default_manager.filter(**{model.USERNAME_FIELD: login_id}).first()


def record(request, login_id: str, method: str, user=None, fail_reason: str | None = None) -> LoginEvent | None:
    if not enabled():
        return None
    ok = fail_reason is None
    agent = request.META.get("HTTP_USER_AGENT", "")
    profile = getattr(user, "profile", None) if user is not None else None
    return LoginEvent.objects.create(
        at=timezone.now(),
        login_id=login_id[:LOGIN_ID_SIZE],
        user=user,
        result=LoginEvent.Result.OK if ok else LoginEvent.Result.FAIL,
        fail_reason=fail_reason,
        method=method,
        ip=cut(client_ip(request), IP_SIZE),
        user_agent=cut(agent, AGENT_SIZE),
        device=device_of(agent),
        role=tier.tier_of(user) if ok and user is not None else None,
        temp_password=bool(ok and profile is not None and profile.must_change_password),
    )


def password_fail_reason(user, codes) -> str:
    if codes == "temp_password_expired":
        return Reason.EXPIRED
    if user is None:
        return Reason.NO_USER
    if not user.is_active:
        return Reason.LOCKED
    return Reason.BAD_PASSWORD


def prune(now) -> int:
    if not enabled():
        return 0
    removed, _ = LoginEvent.objects.filter(at__lt=now - timedelta(days=settings.LOGIN_LOG_KEEP_DAYS)).delete()
    return removed
