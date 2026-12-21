from drf_spectacular.utils import inline_serializer
from rest_framework import serializers

from usage.serializers.dashboard import TOOL_FIELDS

KINDS = ("added", "changed", "removed")
SINCE_SLOTS = {
    "months": "월별 그림: from = 계정 목록 저장 시작일(두 도구 중 늦은 것), since = from 다음 달 1일",
    "events": "변동: from = 계정 목록 저장 시작일, since = from + 1일",
    "reclaim": "회수: from = 계정 목록 저장 시작일, since = 회수 note 의 날짜(셀 수 없는 도구 중 늦은 것)",
    "review": "90일+ 구간: from = 활동 기록 시작일 history_from(두 도구 중 늦은 것), since = from + 90일",
    "reclaimed_months": "월별 회수: from = history_from(두 도구 중 늦은 것), since = 1일 − 30일이 from 이후인 첫 달 1일",
}


def since_slot(name: str, help_text: str):
    return inline_serializer(f"UsageTvSince{name.title().replace('_', '')}", {
        "from": serializers.DateField(),
        "since": serializers.DateField(),
    }, allow_null=True, help_text=help_text)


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
    "idle_bins": serializers.JSONField(),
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
    "since": inline_serializer("UsageTvSince", {
        name: since_slot(name, help_text) for name, help_text in SINCE_SLOTS.items()
    }),
})
