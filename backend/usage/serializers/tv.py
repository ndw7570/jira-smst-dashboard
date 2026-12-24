from drf_spectacular.utils import inline_serializer
from rest_framework import serializers

from usage.serializers.dashboard import TOOL_FIELDS

KINDS = ("added", "changed", "removed")
CHANGE_REASONS = ("inactive", "reactivated", "unassigned", "declined", "seat_changed", "permission", "other")
SINCE_SLOTS = {
    "months": "월별 그림: from = 계정 목록 저장 시작일(두 도구 중 늦은 것), since = from 다음 달 1일",
    "events": "변동: from = 계정 목록 저장 시작일, since = from + 1일",
    "reclaim": "회수: from = 계정 목록 저장 시작일, since = 회수 note 의 시작일(셀 수 없는 도구 중 늦은 것) + 조회 기간 날수 - 1일, 그날 회수가 처음 셈해짐",
    "review": "90일+ 구간: from = 활동 기록 시작일 history_from(두 도구 중 늦은 것), since = from + 90일",
}


def since_slot(name: str, help_text: str):
    return inline_serializer(f"UsageTvSince{name.title()}", {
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
        "covered": serializers.JSONField(help_text="도구별 직전 기간 중 활동 기록 시작일(history_from) 이후 달력 날수, 도구 없으면 null"),
    }),
    "tools": inline_serializer("UsageTvTools", {
        "jira": serializers.JSONField(allow_null=True),
        "smartsheet": serializers.JSONField(allow_null=True),
    }),
    "total": serializers.JSONField(allow_null=True),
    "events": inline_serializer("UsageTvEvents", {
        "totals": inline_serializer("UsageTvEventCounts", {kind: serializers.IntegerField() for kind in KINDS}),
        "changed_by_reason": inline_serializer(
            "UsageTvChangedByReason", {reason: serializers.IntegerField() for reason in CHANGE_REASONS},
        ),
        "by_tool": serializers.JSONField(),
        "prev": serializers.JSONField(help_text="직전 기간 added, changed, removed 와 changed_by_reason"),
        "daily": serializers.JSONField(),
        "recent": serializers.JSONField(
            help_text="day, prev_day, tool, kind, name(가림), reason, detail, source, changed_at, actor(가림)",
        ),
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
    "seats": serializers.JSONField(help_text="도구별 계정 숫자, Jira 는 bought, remaining(가장 최근 metric_day, 없으면 null)"),
    "money": serializers.JSONField(allow_null=True),
    "people_work": serializers.JSONField(
        required=False,
        help_text="PEOPLE_WORK_ENABLED 와 PEOPLE_WORK_TV_ENABLED 가 모두 켜졌을 때만. {days, people:[{name(가림), activity, "
                  "activity_jira, activity_smartsheet, active_days, unit_count, task_total, rate, overdue, "
                  "units:[{tool, name, todo, doing, done, rate, activity}], units_more}], least_people:[people 과 같은 칸], top_active:[{name(가림), "
                  "activity}], least_active:[{name(가림), activity}]}. task_total, rate, overdue 는 "
                  "Jira 만(Jira 몫이 없는 사람은 null), Smartsheet 단위의 todo, doing, done, rate 는 null. "
                  "top_active 는 활동 1건 이상인 사람 가운데 활동 많은 순 5명(같으면 가린 이름 가나다순), least_active 는 "
                  "top_active 에 든 사람을 뺀 나머지에서 활동 적은 순 5명(같으면 가린 이름 가나다순, 부족하면 줄어듦). "
                  "least_people 은 people(활동 많은 순 10명)에 들지 않은 활동 1건 이상인 사람을 활동 적은 순으로 10명까지"
                  "(같으면 가린 이름 가나다순, 부족하면 줄어듦)",
    ),
    "login": inline_serializer("UsageTvLogin", {
        "last": inline_serializer("UsageTvLoginLast", {
            "at": serializers.IntegerField(help_text="epoch ms"),
            "name": serializers.CharField(allow_null=True, help_text="가린 이름"),
            "role": serializers.CharField(help_text="로그인 때 권한 등급"),
        }, allow_null=True),
        "fail_today": serializers.IntegerField(help_text="오늘(KST) 로그인 실패 건수"),
        "ok_today": serializers.IntegerField(help_text="오늘(KST) 로그인 성공 건수, 로그인 기록 요약 today.ok 와 같은 값"),
    }),
    "J": inline_serializer("UsageTvJira", dict(TOOL_FIELDS)),
    "S": inline_serializer("UsageTvSmartsheet", dict(TOOL_FIELDS)),
    "since": inline_serializer("UsageTvSince", {
        name: since_slot(name, help_text) for name, help_text in SINCE_SLOTS.items()
    }),
})
