from django.conf import settings
from django.db import models

class UserProfile(models.Model):
    class Tier(models.TextChoices):
        USER = "user", "일반사용자"
        OPERATOR = "operator", "운영자"
        ADMIN = "admin", "관리자"
        SYSTEM_ADMIN = "master", "시스템 관리자"

    user = models.OneToOneField(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="profile",
    )
    role = models.CharField(max_length=20, null=True, blank=True)
    tier = models.CharField(
        max_length=20, null=False, default=Tier.USER,
        choices=Tier.choices, db_comment="권한등급",
    )
    must_change_password = models.BooleanField(
        default=False, db_comment="임시비밀번호여부(최초로그인시변경필요)",
    )
    temp_password_expires_at = models.DateTimeField(
        null=True, blank=True, db_comment="임시비밀번호만료일시",
    )
    removed_at = models.DateTimeField(
        null=True, blank=True, db_comment="계정삭제(익명화)일시",
    )

    class Meta:
        db_table = "user_profiles"

    def __str__(self):
        return f"{self.user.username} ({self.role or '역할없음'})"


class LoginEvent(models.Model):
    class Result(models.TextChoices):
        OK = "ok", "성공"
        FAIL = "fail", "실패"

    class FailReason(models.TextChoices):
        BAD_PASSWORD = "bad_password", "비밀번호 틀림"
        NO_USER = "no_user", "없는 ID"
        LOCKED = "locked", "잠긴 계정"
        EXPIRED = "expired", "임시 비밀번호 만료"
        THROTTLED = "throttled", "시도 제한"
        GOOGLE_DENIED = "google_denied", "Google 거부"
        GOOGLE_OFF = "google_off", "Google 꺼짐"

    class Method(models.TextChoices):
        PASSWORD = "password", "비밀번호"
        GOOGLE = "google", "Google"

    at = models.DateTimeField(db_comment="시도일시")
    login_id = models.CharField(max_length=150, db_comment="입력한ID")
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name="+",
        db_comment="찾은계정(없는ID면NULL)",
    )
    result = models.CharField(max_length=10, choices=Result.choices, db_comment="결과")
    fail_reason = models.CharField(
        max_length=20, choices=FailReason.choices, null=True, blank=True, db_comment="실패이유",
    )
    method = models.CharField(max_length=10, choices=Method.choices, db_comment="로그인방식")
    ip = models.CharField(max_length=45, null=True, blank=True, db_comment="접속IP")
    user_agent = models.CharField(max_length=300, null=True, blank=True, db_comment="요청머리User-Agent")
    device = models.CharField(max_length=60, null=True, blank=True, db_comment="브라우저와OS요약")
    role = models.CharField(max_length=10, null=True, blank=True, db_comment="성공때권한등급")
    temp_password = models.BooleanField(default=False, db_comment="임시비밀번호로그인여부")

    class Meta:
        db_table = "login_event"
        indexes = [
            models.Index(fields=["at"], name="ix_login_event_at"),
            models.Index(fields=["login_id", "at"], name="ix_login_event_login_id_at"),
            models.Index(fields=["result", "at"], name="ix_login_event_result_at"),
        ]
        constraints = [
            models.CheckConstraint(condition=models.Q(result__in=["ok", "fail"]), name="ck_login_event_result"),
            models.CheckConstraint(
                condition=models.Q(fail_reason__isnull=True)
                | models.Q(fail_reason__in=[
                    "bad_password", "no_user", "locked", "expired", "throttled", "google_denied", "google_off",
                ]),
                name="ck_login_event_fail_reason",
            ),
            models.CheckConstraint(condition=models.Q(method__in=["password", "google"]), name="ck_login_event_method"),
        ]
