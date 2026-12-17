import django.db.models.deletion
from django.conf import settings
from django.db import migrations, models


class Migration(migrations.Migration):
    initial = True

    dependencies = [
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.CreateModel(
            name="UserProfile",
            fields=[
                (
                    "id",
                    models.BigAutoField(
                        auto_created=True,
                        primary_key=True,
                        serialize=False,
                        verbose_name="ID",
                    ),
                ),
                ("role", models.CharField(blank=True, max_length=20, null=True)),
                (
                    "tier",
                    models.CharField(
                        choices=[
                            ("user", "일반사용자"),
                            ("operator", "운영자"),
                            ("admin", "관리자"),
                            ("master", "시스템 관리자"),
                        ],
                        db_comment="권한등급",
                        default="user",
                        max_length=20,
                    ),
                ),
                (
                    "must_change_password",
                    models.BooleanField(
                        db_comment="임시비밀번호여부(최초로그인시변경필요)",
                        default=False,
                    ),
                ),
                (
                    "temp_password_expires_at",
                    models.DateTimeField(
                        blank=True, db_comment="임시비밀번호만료일시", null=True
                    ),
                ),
                (
                    "removed_at",
                    models.DateTimeField(
                        blank=True, db_comment="계정삭제(익명화)일시", null=True
                    ),
                ),
                (
                    "user",
                    models.OneToOneField(
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="profile",
                        to=settings.AUTH_USER_MODEL,
                    ),
                ),
            ],
            options={
                "db_table": "user_profiles",
            },
        ),
    ]
