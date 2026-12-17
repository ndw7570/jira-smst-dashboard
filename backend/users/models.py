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
