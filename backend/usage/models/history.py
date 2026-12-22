from django.conf import settings
from django.db import models


TOOLS = ["jira", "smartsheet"]


class Tool(models.TextChoices):
    JIRA = "jira", "Jira"
    SMARTSHEET = "smartsheet", "Smartsheet"


class Activity(models.Model):
    Tool = Tool

    tool = models.CharField(max_length=10, choices=Tool.choices)
    user_key = models.CharField(max_length=254)
    unit_id = models.BigIntegerField()
    item_id = models.BigIntegerField()
    day = models.DateField()

    class Meta:
        db_table = "activity"
        indexes = [
            models.Index(fields=["tool", "day"], name="ix_activity_tool_day"),
            models.Index(fields=["tool", "user_key", "day"], name="ix_activity_tool_user_day"),
        ]
        constraints = [
            models.UniqueConstraint(fields=["tool", "user_key", "item_id", "day"], name="uq_activity_tool_user_item_day"),
            models.CheckConstraint(condition=models.Q(tool__in=TOOLS), name="ck_activity_tool"),
        ]


class AccountDay(models.Model):
    Tool = Tool

    day = models.DateField()
    tool = models.CharField(max_length=10, choices=Tool.choices)
    user_key = models.CharField(max_length=254)

    class Meta:
        db_table = "account_day"
        indexes = [models.Index(fields=["tool", "day"], name="ix_account_day_tool_day")]
        constraints = [
            models.UniqueConstraint(fields=["day", "tool", "user_key"], name="uq_account_day_day_tool_user"),
            models.CheckConstraint(condition=models.Q(tool__in=TOOLS), name="ck_account_day_tool"),
        ]


class AccountEvent(models.Model):
    Tool = Tool

    class Kind(models.TextChoices):
        REMOVED = "removed", "빠짐"
        ADDED = "added", "들어옴"
        CHANGED = "changed", "수정"

    class Reason(models.TextChoices):
        DELETED = "deleted", "삭제"
        INACTIVE = "inactive", "비활성"
        UNASSIGNED = "unassigned", "배정 해제"
        DECLINED = "declined", "초대 거절"
        SEAT_CHANGED = "seat_changed", "좌석 변경"
        OTHER = "other", "기타"

    day = models.DateField()
    tool = models.CharField(max_length=10, choices=Tool.choices)
    user_key = models.CharField(max_length=254)
    kind = models.CharField(max_length=10, choices=Kind.choices)
    prev_day = models.DateField()
    reason = models.CharField(max_length=20, choices=Reason.choices, null=True, blank=True)
    changed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "account_event"
        indexes = [models.Index(fields=["tool", "kind", "day"], name="ix_account_event_tool_kind_day")]
        constraints = [
            models.UniqueConstraint(fields=["day", "tool", "user_key"], name="uq_account_event_day_tool_user"),
            models.CheckConstraint(condition=models.Q(tool__in=TOOLS), name="ck_account_event_tool"),
            models.CheckConstraint(
                condition=models.Q(kind__in=["removed", "added", "changed"]), name="ck_account_event_kind",
            ),
            models.CheckConstraint(
                condition=models.Q(reason__isnull=True)
                | models.Q(reason__in=["deleted", "inactive", "unassigned", "declined", "seat_changed", "other"]),
                name="ck_account_event_reason",
            ),
        ]


class MetricDay(models.Model):
    Tool = Tool

    day = models.DateField()
    tool = models.CharField(max_length=10, choices=Tool.choices)
    name = models.CharField(max_length=40)
    value = models.IntegerField()

    class Meta:
        db_table = "metric_day"
        constraints = [
            models.UniqueConstraint(fields=["day", "tool", "name"], name="uq_metric_day_day_tool_name"),
            models.CheckConstraint(condition=models.Q(tool__in=TOOLS), name="ck_metric_day_tool"),
        ]


class CollectRun(models.Model):
    class Kind(models.TextChoices):
        INCREMENTAL = "incremental", "증분"
        FULL = "full", "전체"
        FILL = "fill", "활동 채우기"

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
    fill_day = models.DateField(null=True, blank=True)

    class Meta:
        db_table = "collect_run"
        indexes = [
            models.Index(fields=["tool", "kind", "status", "started_at"], name="ix_collect_run_lookup"),
        ]
        constraints = [
            models.CheckConstraint(condition=models.Q(kind__in=["incremental", "full", "fill"]), name="ck_collect_run_kind"),
            models.CheckConstraint(condition=models.Q(tool__in=["jira", "smartsheet"]), name="ck_collect_run_tool"),
            models.CheckConstraint(
                condition=models.Q(status__in=["running", "ok", "failed"]), name="ck_collect_run_status",
            ),
        ]


class CollectRequest(models.Model):
    Tool = Tool

    tool = models.CharField(max_length=10, choices=Tool.choices)
    requested_at = models.DateTimeField()
    requested_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+",
    )
    run = models.ForeignKey(CollectRun, null=True, blank=True, on_delete=models.SET_NULL, related_name="requests")

    class Meta:
        db_table = "collect_request"
        indexes = [models.Index(fields=["tool", "requested_at"], name="ix_collect_request_tool_at")]
        constraints = [
            models.CheckConstraint(condition=models.Q(tool__in=TOOLS), name="ck_collect_request_tool"),
        ]
