from drf_spectacular.utils import inline_serializer
from rest_framework import serializers

TOOL_NAMES = ["jira", "smartsheet"]

PeopleWorkUnit = inline_serializer("UsagePeopleWorkUnit", {
    "tool": serializers.ChoiceField(choices=TOOL_NAMES),
    "id": serializers.CharField(help_text="j:<id> 또는 s:<id>"),
    "name": serializers.CharField(),
    "task_total": serializers.IntegerField(),
    "todo": serializers.IntegerField(),
    "doing": serializers.IntegerField(),
    "done": serializers.IntegerField(),
    "rate": serializers.IntegerField(allow_null=True, help_text="정수 %, 맡은 작업 0 이면 null"),
    "overdue": serializers.IntegerField(allow_null=True, help_text="Smartsheet 시트에 기한 칸이 없으면 null"),
    "activity": serializers.IntegerField(),
}, many=True)

PeopleWorkResponse = inline_serializer("UsagePeopleWork", {
    "summary": inline_serializer("UsagePeopleWorkSummary", {
        "people_active": serializers.IntegerField(),
        "task_total": serializers.IntegerField(),
        "done_total": serializers.IntegerField(),
        "rate": serializers.IntegerField(allow_null=True),
        "overdue": serializers.IntegerField(),
    }),
    "people": inline_serializer("UsagePeopleWorkPerson", {
        "key": serializers.CharField(),
        "name": serializers.CharField(),
        "email": serializers.CharField(),
        "tools": serializers.ListField(child=serializers.CharField(), help_text="jira, smartsheet 가운데 맡은 작업이나 활동이 있는 도구"),
        "unit_count": serializers.IntegerField(),
        "task_total": serializers.IntegerField(),
        "todo": serializers.IntegerField(),
        "doing": serializers.IntegerField(),
        "done": serializers.IntegerField(),
        "rate": serializers.IntegerField(allow_null=True),
        "overdue": serializers.IntegerField(allow_null=True, help_text="null 이 아닌 단위의 합, 모두 null 이면 null"),
        "activity": serializers.IntegerField(),
        "active_days": serializers.IntegerField(),
        "last_activity_day": serializers.DateField(allow_null=True),
        "daily": serializers.ListField(child=serializers.IntegerField(), help_text="기간 날마다 활동 수"),
        "units": PeopleWorkUnit,
    }, many=True),
    "ss_sheets_without_assignee": serializers.IntegerField(),
})
