from drf_spectacular.utils import inline_serializer
from rest_framework import serializers

UnitResponse = inline_serializer("UsageUnit", {
    "id": serializers.CharField(),
    "name": serializers.CharField(),
    "tool": serializers.ChoiceField(choices=["jira", "smartsheet"]),
    "kind": serializers.ChoiceField(choices=["space", "workspace", "sheet"]),
    "parent": inline_serializer("UsageUnitParent", {
        "id": serializers.CharField(),
        "name": serializers.CharField(),
    }, allow_null=True),
    "period": inline_serializer("UsageUnitPeriod", {
        "from": serializers.DateField(),
        "to": serializers.DateField(),
        "days": serializers.IntegerField(),
    }),
    "items": serializers.IntegerField(),
    "people": serializers.IntegerField(),
    "last_days": serializers.IntegerField(allow_null=True),
    "persons": inline_serializer("UsageUnitPerson", {
        "name": serializers.CharField(),
        "email": serializers.CharField(),
        "count": serializers.IntegerField(),
        "last": serializers.DateField(),
        "listed": serializers.BooleanField(),
    }, many=True),
    "outsiders": serializers.IntegerField(),
    "children": serializers.JSONField(),
    "last_day": serializers.DateField(allow_null=True),
    "last_persons": inline_serializer("UsageUnitLastPerson", {
        "name": serializers.CharField(),
        "email": serializers.CharField(),
        "count": serializers.IntegerField(),
    }, many=True),
    "owner": serializers.JSONField(allow_null=True, help_text="{name, email}, 워크스페이스는 null"),
    "progress": serializers.JSONField(allow_null=True, help_text="{done, total}, Jira 스페이스와 Smartsheet 시트, total 0 이나 없음이면 null"),
    "created": serializers.JSONField(allow_null=True, help_text="{day, estimated}"),
    "first_activity": serializers.JSONField(allow_null=True, help_text="{day, before_history}"),
})
