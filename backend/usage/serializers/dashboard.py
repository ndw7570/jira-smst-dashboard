from drf_spectacular.utils import inline_serializer
from rest_framework import serializers

LAST_RUN_FIELDS = {
    "kind": serializers.CharField(),
    "status": serializers.CharField(),
    "started_at": serializers.IntegerField(),
    "finished_at": serializers.IntegerField(allow_null=True),
    "error": serializers.CharField(allow_null=True),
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
    "J": tool_state("UsageDashboardJira", True),
    "S": tool_state("UsageDashboardSmartsheet", True),
    "site": inline_serializer("UsageSite", {
        "jira": serializers.CharField(),
        "smartsheet": serializers.CharField(),
    }),
})

StatusResponse = inline_serializer("UsageStatus", {
    "J": tool_state("UsageStatusJira", True),
    "S": tool_state("UsageStatusSmartsheet", True),
})
