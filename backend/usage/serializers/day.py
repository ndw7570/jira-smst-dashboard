from drf_spectacular.utils import inline_serializer
from rest_framework import serializers

DayResponse = inline_serializer("UsageDay", {
    "tool": serializers.ChoiceField(choices=["jira", "smartsheet"]),
    "day": serializers.DateField(),
    "items": serializers.IntegerField(),
    "people": serializers.IntegerField(),
    "persons": inline_serializer("UsageDayPerson", {
        "name": serializers.CharField(),
        "email": serializers.CharField(),
        "count": serializers.IntegerField(),
    }, many=True),
    "outsiders": serializers.IntegerField(),
    "units": inline_serializer("UsageDayUnit", {
        "id": serializers.CharField(),
        "name": serializers.CharField(),
        "value": serializers.IntegerField(),
        "people": serializers.IntegerField(),
    }, many=True),
})
