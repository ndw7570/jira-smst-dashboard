from drf_spectacular.utils import inline_serializer
from rest_framework import serializers

TOOL_NAMES = ["jira", "smartsheet"]
JIRA_ONLY = "Jira 만. Smartsheet 단위와 Jira 몫이 없는 사람, tool=smartsheet 이면 null"
DATES_NOTE = "Jira 만. 맡은 티켓이 없거나 Smartsheet 단위, Jira 몫이 없는 사람, tool=smartsheet 이면 null"
STAGE_NAMES = ["todo", "doing", "done"]


def date_fields() -> dict:
    return {
        "start_date": serializers.DateField(
            allow_null=True,
            help_text="맡은 티켓 시작일 가운데 가장 이른 날. 티켓 시작일 = Start date, 없으면 만든 날(KST). " + DATES_NOTE,
        ),
        "start_is_created": serializers.BooleanField(
            allow_null=True, help_text="가장 이른 날을 실제 Start date 로 가진 티켓이 없으면 true. " + DATES_NOTE,
        ),
        "end_date": serializers.DateField(
            allow_null=True, help_text="맡은 티켓 기한 가운데 가장 늦은 날, 기한이 하나도 없으면 null. " + DATES_NOTE,
        ),
    }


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
    **date_fields(),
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
        **date_fields(),
        "activity": serializers.IntegerField(help_text="activity_jira + activity_smartsheet"),
        "activity_jira": serializers.IntegerField(),
        "activity_smartsheet": serializers.IntegerField(),
        "active_days": serializers.IntegerField(),
        "last_activity_day": serializers.DateField(allow_null=True),
        "daily": serializers.ListField(child=serializers.IntegerField(), help_text="기간 날마다 활동 수"),
        "units": PeopleWorkUnit,
    }, many=True),
})

PeopleWorkTicketsResponse = inline_serializer("UsagePeopleWorkTickets", {
    "total": serializers.IntegerField(help_text="조건에 맞는 티켓 수, 그런 사람이 없으면 0"),
    "page": serializers.IntegerField(),
    "page_size": serializers.IntegerField(help_text="한 쪽 50건"),
    "tickets": inline_serializer("UsagePeopleWorkTicket", {
        "key": serializers.CharField(allow_null=True),
        "url": serializers.CharField(allow_null=True, help_text="JIRA_BASE_URL/browse/<key>, JIRA_BASE_URL 이 비었으면 null"),
        "summary": serializers.CharField(allow_null=True),
        "parent_key": serializers.CharField(allow_null=True),
        "parent_summary": serializers.CharField(allow_null=True),
        "stage": serializers.ChoiceField(choices=STAGE_NAMES),
        "start_date": serializers.DateField(help_text="Start date, 없으면 만든 날(KST)"),
        "start_is_created": serializers.BooleanField(help_text="Start date 가 없어 만든 날로 대신했으면 true"),
        "end_date": serializers.DateField(allow_null=True, help_text="기한"),
        "done_date": serializers.DateField(allow_null=True, help_text="완료 티켓만, 완료로 바뀐 시각의 KST 날짜"),
        "overdue": serializers.BooleanField(help_text="미완료이고 기한이 오늘보다 앞"),
        "priority": serializers.CharField(allow_null=True),
        "updated_at": serializers.DateTimeField(),
    }, many=True, help_text="종료일 빠른 순, 없는 것은 뒤, 같으면 key"),
})
