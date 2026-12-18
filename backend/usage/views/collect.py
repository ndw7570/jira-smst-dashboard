from django.utils import timezone
from django.utils.translation import gettext_lazy as _
from drf_spectacular.utils import extend_schema, inline_serializer
from rest_framework import serializers
from rest_framework.exceptions import APIException
from rest_framework.views import APIView

from core import errors
from core.views.response import success_response
from usage.roles import IsSystemAdmin
from usage.services import collect_request
from usage.services.api_time import to_ms

COLLECT_TOOL_INVALID = errors.add(
    errors.ErrorCode("COLLECT_TOOL_INVALID", 40006, 400, _("tool 은 jira 또는 smartsheet 입니다.")),
)
COLLECT_WAIT = errors.add(errors.ErrorCode("COLLECT_WAIT", 42902, 429, _("잠시 뒤 다시 요청하세요.")))

CollectRequestBody = inline_serializer("UsageCollectFullRequest", {
    "tool": serializers.ChoiceField(choices=collect_request.TOOLS),
})
CollectRequestAccepted = inline_serializer("UsageCollectFullAccepted", {
    "tool": serializers.CharField(),
    "requested_at": serializers.IntegerField(),
})


class CollectToolInvalid(APIException):
    status_code = COLLECT_TOOL_INVALID.status
    error_code = COLLECT_TOOL_INVALID.name
    default_detail = COLLECT_TOOL_INVALID.message


class CollectWait(APIException):
    status_code = COLLECT_WAIT.status
    error_code = COLLECT_WAIT.name
    default_detail = COLLECT_WAIT.message

    def __init__(self, detail, wait):
        super().__init__(detail)
        self.wait = wait


class CollectFullView(APIView):
    permission_classes = [IsSystemAdmin]

    @extend_schema(request=CollectRequestBody, responses={202: CollectRequestAccepted})
    def post(self, request):
        tool = request.data.get("tool") if isinstance(request.data, dict) else None
        if tool not in collect_request.TOOLS:
            raise CollectToolInvalid()
        try:
            accepted = collect_request.accept(tool, request.user, timezone.now())
        except collect_request.CollectWait as wait:
            raise CollectWait(wait.message, wait.seconds) from wait
        return success_response({"tool": accepted.tool, "requested_at": to_ms(accepted.requested_at)}, status=202)
