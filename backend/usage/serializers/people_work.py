from drf_spectacular.utils import inline_serializer
from rest_framework import serializers

TOOL_NAMES = ["jira", "smartsheet"]
JIRA_ONLY = "Jira 만. Smartsheet 단위와 Jira 몫이 없는 사람, tool=smartsheet 이면 null"

PeopleWorkUnit = inline_serializer("UsagePeopleWorkUnit", {
    "tool": serializers.ChoiceField(choices=TOOL_NAMES),
    "id": serializers.CharField(help_text="j:<id> 또는 s:<id>"),
    "name": serializers.CharField(),
    "task_total": serializers.IntegerField(allow_null=True, help_text="Jira 만, Smartsheet 는 null"),
    "todo": serializers.IntegerField(allow_null=True, help_text="Jira 만, Smartsheet 는 null"),
    "doing": serializers.IntegerField(allow_null=True, help_text="Jira 만, Smartsheet 는 null"),
    "done": serializers.IntegerField(allow_null=True, help_text="Jira 만, Smartsheet 는 null"),
    "rate": serializers.IntegerField(allow_null=True, help_text="정수 %, 맡은 작업 0 이면 null, Smartsheet 는 null"),
    "overdue": serializers.IntegerField(allow_null=True, help_text="Jira 만, Smartsheet 는 null"),
    "sheet_rate": serializers.IntegerField(
        required=False, allow_null=True,
        help_text="Smartsheet 만. 시트 전체 완료율(done_total ÷ row_total 정수 %), row_total 이 null 이나 0 이면 null",
    ),
    "activity": serializers.IntegerField(),
}, many=True)

PeopleWorkResponse = inline_serializer("UsagePeopleWork", {
    "summary": inline_serializer("UsagePeopleWorkSummary", {
        "people_total": serializers.IntegerField(help_text="목록에 들어간 사람 수"),
        "people_active": serializers.IntegerField(),
        "task_total": serializers.IntegerField(allow_null=True, help_text="Jira 만, tool=smartsheet 이면 null"),
        "done_total": serializers.IntegerField(allow_null=True, help_text="Jira 만, tool=smartsheet 이면 null"),
        "rate": serializers.IntegerField(allow_null=True),
        "overdue": serializers.IntegerField(allow_null=True, help_text="Jira 만, tool=smartsheet 이면 null"),
    }),
    "people": inline_serializer("UsagePeopleWorkPerson", {
        "key": serializers.CharField(),
        "name": serializers.CharField(),
        "email": serializers.CharField(),
        "tools": serializers.ListField(child=serializers.CharField(), help_text="jira, smartsheet 가운데 맡은 작업이나 활동이 있는 도구"),
        "unit_count": serializers.IntegerField(),
        "task_total": serializers.IntegerField(allow_null=True, help_text=JIRA_ONLY),
        "todo": serializers.IntegerField(allow_null=True, help_text=JIRA_ONLY),
        "doing": serializers.IntegerField(allow_null=True, help_text=JIRA_ONLY),
        "done": serializers.IntegerField(allow_null=True, help_text=JIRA_ONLY),
        "rate": serializers.IntegerField(allow_null=True, help_text=JIRA_ONLY),
        "overdue": serializers.IntegerField(allow_null=True, help_text=JIRA_ONLY),
        "activity": serializers.IntegerField(help_text="activity_jira + activity_smartsheet"),
        "activity_jira": serializers.IntegerField(),
        "activity_smartsheet": serializers.IntegerField(),
        "active_days": serializers.IntegerField(),
        "last_activity_day": serializers.DateField(allow_null=True),
        "daily": serializers.ListField(child=serializers.IntegerField(), help_text="기간 날마다 활동 수"),
        "units": PeopleWorkUnit,
    }, many=True),
})
