from drf_spectacular.utils import inline_serializer
from rest_framework import serializers

from users.models import LoginEvent


def check_order(attrs):
    if attrs.get("from") and attrs.get("to") and attrs["from"] > attrs["to"]:
        raise serializers.ValidationError({"from": "시작일이 끝일보다 늦습니다."})
    return attrs


LoginQuery = type("LoginQuery", (serializers.Serializer,), {
    "result": serializers.ChoiceField(choices=LoginEvent.Result.choices, required=False),
    "login_id": serializers.CharField(required=False, max_length=150),
    "from": serializers.DateField(required=False, help_text="YYYY-MM-DD, KST"),
    "to": serializers.DateField(required=False, help_text="YYYY-MM-DD, KST"),
    "page": serializers.IntegerField(required=False, min_value=1, default=1),
    "validate": lambda self, attrs: check_order(attrs),
})

OK_FIELDS = {
    "at": serializers.IntegerField(help_text="epoch ms"),
    "login_id": serializers.CharField(),
    "name": serializers.CharField(allow_null=True, help_text="가린 이름"),
    "ip": serializers.CharField(allow_null=True),
    "role": serializers.CharField(allow_null=True, help_text="성공 때 권한 등급"),
    "method": serializers.ChoiceField(choices=LoginEvent.Method.choices),
    "device": serializers.CharField(allow_null=True),
    "temp_password": serializers.BooleanField(),
}

LoginSummaryResponse = inline_serializer("AuthLoginSummary", {
    "ok": inline_serializer("AuthLoginOk", OK_FIELDS, many=True),
    "fail": inline_serializer("AuthLoginFailId", {
        "login_id": serializers.CharField(help_text="없는 ID 면 앞 두 글자 + ***"),
        "known": serializers.BooleanField(),
        "streak": serializers.IntegerField(help_text="마지막 성공 이후 연속 실패"),
        "last_fail": serializers.IntegerField(help_text="epoch ms"),
        "last_ok": serializers.IntegerField(allow_null=True, help_text="epoch ms"),
    }, many=True),
    "today": inline_serializer("AuthLoginToday", {
        "ok": serializers.IntegerField(),
        "fail": serializers.IntegerField(),
    }),
    "keep_days": serializers.IntegerField(help_text="LOGIN_LOG_KEEP_DAYS"),
})

LoginPageResponse = inline_serializer("AuthLoginPage", {
    "rows": inline_serializer("AuthLoginRow", {
        **OK_FIELDS,
        "login_id": serializers.CharField(help_text="없는 ID 면 앞 두 글자 + ***"),
        "known": serializers.BooleanField(),
        "result": serializers.ChoiceField(choices=LoginEvent.Result.choices),
        "fail_reason": serializers.ChoiceField(choices=LoginEvent.FailReason.choices, allow_null=True),
        "user_agent": serializers.CharField(allow_null=True),
    }, many=True),
    "page": serializers.IntegerField(),
    "has_more": serializers.BooleanField(),
    "keep_days": serializers.IntegerField(),
})
