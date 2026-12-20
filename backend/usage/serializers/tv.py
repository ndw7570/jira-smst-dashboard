from drf_spectacular.utils import inline_serializer
from rest_framework import serializers

from usage.serializers.dashboard import TOOL_FIELDS

KINDS = ("added", "changed", "removed")

TvResponse = inline_serializer("UsageTv", {
    "today": serializers.DateField(),
    "period": inline_serializer("UsageTvPeriod", {
        "from": serializers.DateField(),
        "to": serializers.DateField(),
        "days": serializers.IntegerField(),
    }),
    "prev": inline_serializer("UsageTvPrevPeriod", {
        "from": serializers.DateField(),
        "to": serializers.DateField(),
    }),
    "tools": inline_serializer("UsageTvTools", {
        "jira": serializers.JSONField(allow_null=True),
        "smartsheet": serializers.JSONField(allow_null=True),
    }),
    "total": serializers.JSONField(allow_null=True),
    "events": inline_serializer("UsageTvEvents", {
        "totals": inline_serializer("UsageTvEventCounts", {kind: serializers.IntegerField() for kind in KINDS}),
        "by_tool": serializers.JSONField(),
        "prev": serializers.JSONField(),
        "daily": serializers.JSONField(),
        "recent": serializers.JSONField(),
    }),
    "persons": inline_serializer("UsageTvPersons", {
        "used": serializers.IntegerField(),
        "unused": serializers.IntegerField(),
        "review": serializers.IntegerField(),
        "used_rate": serializers.IntegerField(allow_null=True),
        "idle_bins": serializers.JSONField(),
        "rows": serializers.JSONField(),
    }),
    "reclaim_total": serializers.JSONField(),
    "reclaimed_list": serializers.JSONField(),
    "seats": serializers.JSONField(),
    "money": serializers.JSONField(allow_null=True),
    "J": inline_serializer("UsageTvJira", dict(TOOL_FIELDS)),
    "S": inline_serializer("UsageTvSmartsheet", dict(TOOL_FIELDS)),
})
