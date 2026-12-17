from django.db import models


class DailyUsage(models.Model):
    class Tool(models.TextChoices):
        JIRA = "jira", "Jira"
        SMARTSHEET = "smartsheet", "Smartsheet"

    class Status(models.TextChoices):
        ACTIVE = "active", "활성"
        CAUTION = "caution", "주의"
        UNUSED = "unused", "미사용"

    day = models.DateField()
    tool = models.CharField(max_length=10, choices=Tool.choices)
    user_key = models.CharField(max_length=254)
    status = models.CharField(max_length=10, choices=Status.choices)
    last_active_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "daily_usage"
        indexes = [models.Index(fields=["day", "tool"], name="ix_daily_usage_day_tool")]
        constraints = [
            models.UniqueConstraint(fields=["day", "tool", "user_key"], name="uq_daily_usage_day_tool_user"),
            models.CheckConstraint(condition=models.Q(tool__in=["jira", "smartsheet"]), name="ck_daily_usage_tool"),
            models.CheckConstraint(
                condition=models.Q(status__in=["active", "caution", "unused"]), name="ck_daily_usage_status",
            ),
        ]


class CollectRun(models.Model):
    class Kind(models.TextChoices):
        INCREMENTAL = "incremental", "증분"
        FULL = "full", "전체"

    class Tool(models.TextChoices):
        JIRA = "jira", "Jira"
        SMARTSHEET = "smartsheet", "Smartsheet"

    class Status(models.TextChoices):
        RUNNING = "running", "진행"
        OK = "ok", "성공"
        FAILED = "failed", "실패"

    kind = models.CharField(max_length=12, choices=Kind.choices)
    tool = models.CharField(max_length=10, choices=Tool.choices)
    started_at = models.DateTimeField()
    finished_at = models.DateTimeField(null=True, blank=True)
    status = models.CharField(max_length=10, choices=Status.choices)
    api_calls = models.IntegerField(default=0)
    error = models.TextField(null=True, blank=True)

    class Meta:
        db_table = "collect_run"
        indexes = [
            models.Index(fields=["tool", "kind", "status", "started_at"], name="ix_collect_run_lookup"),
        ]
        constraints = [
            models.CheckConstraint(condition=models.Q(kind__in=["incremental", "full"]), name="ck_collect_run_kind"),
            models.CheckConstraint(condition=models.Q(tool__in=["jira", "smartsheet"]), name="ck_collect_run_tool"),
            models.CheckConstraint(
                condition=models.Q(status__in=["running", "ok", "failed"]), name="ck_collect_run_status",
            ),
        ]
