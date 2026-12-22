from drf_spectacular.utils import inline_serializer
from rest_framework import serializers

LAST_RUN_FIELDS = {
    "kind": serializers.CharField(),
    "status": serializers.CharField(),
    "started_at": serializers.IntegerField(),
    "finished_at": serializers.IntegerField(allow_null=True),
    "error": serializers.CharField(allow_null=True),
}

FILL_ERROR_FIELDS = {
    "error": serializers.CharField(),
    "at": serializers.IntegerField(),
}

TOOL_FIELDS = {
    "at": serializers.IntegerField(allow_null=True),
    "error": serializers.CharField(allow_null=True),
    "stale": serializers.CharField(allow_null=True),
}


def tool_state(name, with_last_run):
    fields = dict(TOOL_FIELDS)
    if with_last_run:
        fields["last_run"] = inline_serializer(f"{name}LastRun", LAST_RUN_FIELDS, allow_null=True)
    return inline_serializer(name, fields)


TOTAL_FIELDS = ("target", "reclaimed", "new", "remaining")

DashboardResponse = inline_serializer("UsageDashboard", {
    "today": serializers.DateField(),
    "period": inline_serializer("UsagePeriod", {
        "from": serializers.DateField(),
        "to": serializers.DateField(),
        "days": serializers.IntegerField(),
    }),
    "prev": inline_serializer("UsagePrevPeriod", {
        "from": serializers.DateField(),
        "to": serializers.DateField(),
        "covered": serializers.JSONField(help_text="도구별 직전 기간 중 활동 기록 시작일(history_from) 이후 달력 날수, 도구 없으면 null"),
    }),
    "max_days": serializers.IntegerField(),
    "tools": inline_serializer("UsageTools", {
        "jira": serializers.JSONField(allow_null=True),
        "smartsheet": serializers.JSONField(allow_null=True),
    }),
    "reclaim_total": inline_serializer("UsageReclaimTotal", {
        name: serializers.IntegerField(allow_null=True) for name in TOTAL_FIELDS
    }),
    "persons": serializers.JSONField(),
    "risk": serializers.JSONField(allow_null=True),
    "risk_jira": serializers.JSONField(
        allow_null=True,
        help_text="[{key, project, summary, assignee, due, overdue_days, priority, flagged, status, updated, url}], 기한 오름차순",
    ),
    "risk_jira_total": serializers.JSONField(allow_null=True, help_text="{overdue_open, open_total, day}, metric_day 가장 최근 날"),
    "J": tool_state("UsageDashboardJira", True),
    "S": tool_state("UsageDashboardSmartsheet", True),
    "site": inline_serializer("UsageSite", {
        "jira": serializers.CharField(),
        "smartsheet": serializers.CharField(),
    }),
    "tv_enabled": serializers.BooleanField(),
})
