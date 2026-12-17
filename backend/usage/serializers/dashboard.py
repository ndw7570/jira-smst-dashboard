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


DashboardResponse = inline_serializer("UsageDashboard", {
    "R": serializers.JSONField(),
    "J": tool_state("UsageDashboardJira", False),
    "S": tool_state("UsageDashboardSmartsheet", False),
    "site": inline_serializer("UsageSite", {
        "jira": serializers.CharField(),
        "smartsheet": serializers.CharField(),
    }),
})

StatusResponse = inline_serializer("UsageStatus", {
    "J": tool_state("UsageStatusJira", True),
    "S": tool_state("UsageStatusSmartsheet", True),
})
