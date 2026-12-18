import secrets
from datetime import timedelta

from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from core import audit
from core.models.audit import AuditEntry
from users.models import UserProfile

User = get_user_model()

CODE_LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ"
CODE_DIGITS = "23456789"
CODE_SYMBOLS = "-_.!@#"
CODE_ALPHABET = CODE_LETTERS + CODE_DIGITS
TEMP_PASSWORD_LENGTH = 12
TEMP_PASSWORD_DAYS = 7


def make_temp_password() -> str:
    chars = [secrets.choice(CODE_LETTERS), secrets.choice(CODE_DIGITS), secrets.choice(CODE_SYMBOLS)]
    chars += [secrets.choice(CODE_ALPHABET) for _ in range(TEMP_PASSWORD_LENGTH - len(chars))]
    secrets.SystemRandom().shuffle(chars)
    return "".join(chars)


def _guard_login_id(login_id: str) -> str:
    login_id = (login_id or "").strip()
    if not login_id:
        raise ValidationError({"login_id": "로그인 ID(회사 메일)가 비었습니다. 입력하세요"})
    if login_id.lower().startswith("deleted-"):
        raise ValidationError({"login_id": "deleted- 로 시작하는 로그인 ID 는 쓸 수 없습니다."})
    if User.objects.filter(username__iexact=login_id).exists():
        raise ValidationError({"login_id": "이미 있는 로그인 ID 입니다."})
    return login_id


def _guard_password(password: str, user: User) -> None:
    try:
        validate_password(password, user)
    except DjangoValidationError as exc:
        raise ValidationError({"password": list(exc.messages)})


@transaction.atomic
def create_account(*, login_id: str, role: str) -> tuple[User, str]:
    login_id = _guard_login_id(login_id)

    password = make_temp_password()
    user = User.objects.create_user(
        username=login_id, email=login_id, password=password,
        is_staff=False, is_superuser=False,
    )
    _guard_password(password, user)

    UserProfile.objects.create(
        user=user,
        role=role,
        must_change_password=True,
        temp_password_expires_at=timezone.now() + timedelta(days=TEMP_PASSWORD_DAYS),
    )
    return user, password


@transaction.atomic
def change_password(user: User, *, current: str, new: str) -> None:
    if not user.check_password(current):
        raise ValidationError({"current_password": "현재 비밀번호가 맞지 않습니다."})
    if current == new:
        raise ValidationError({"new_password": "지금 쓰는 비밀번호와 같습니다. 다른 비밀번호를 정하세요"})

    _guard_password(new, user)
    user.set_password(new)
    user.save(update_fields=["password"])

    profile = getattr(user, "profile", None)
    if profile is not None:
        profile.must_change_password = False
        profile.temp_password_expires_at = None
        profile.save(update_fields=["must_change_password", "temp_password_expires_at"])


@transaction.atomic
def reset_password(user: User, *, by: User) -> str:
    if user.pk == by.pk:
        raise ValidationError({
            "detail": "자기 비밀번호는 이 길로 바꾸지 않습니다. 비밀번호 변경을 쓰세요.",
        })

    password = make_temp_password()
    _guard_password(password, user)
    user.set_password(password)
    user.save(update_fields=["password"])

    profile, _ = UserProfile.objects.get_or_create(user=user)
    profile.must_change_password = True
    profile.temp_password_expires_at = timezone.now() + timedelta(days=TEMP_PASSWORD_DAYS)
    profile.save(update_fields=["must_change_password", "temp_password_expires_at"])

    audit.record(
        by, "비밀번호 재발급", f"#{user.pk} — 임시 비밀번호 {TEMP_PASSWORD_DAYS}일",
        target=user, default_role=AuditEntry.SYSTEM_ROLE,
    )
    return password


def temp_password_expired(user) -> bool:
    profile = getattr(user, "profile", None)
    if profile is None or not profile.must_change_password:
        return False
    due = profile.temp_password_expires_at
    return due is not None and due < timezone.now()
