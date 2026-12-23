from django.conf import settings
from django.utils import timezone
from django.utils.translation import gettext_lazy as _
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework.exceptions import APIException
from rest_framework.views import APIView

from core import errors
from core.views.response import success_response
from usage.roles import IsAdminOrAbove, PeopleWorkEnabled
from usage.serializers.people_work import PeopleWorkResponse
from usage.services import people_work
from usage.services.api_time import kst_day
from usage.services.period import PeriodError, parse_period
from usage.views.dashboard import InvalidPeriod

INVALID_TOOL = errors.add(
    errors.ErrorCode("INVALID_TOOL", 40008, 400, _("tool 은 all, jira, smartsheet 가운데 하나입니다.")),
)


class InvalidTool(APIException):
    status_code = INVALID_TOOL.status
    error_code = INVALID_TOOL.name
    default_detail = INVALID_TOOL.message


def period_params(params) -> dict:
    return {"from": params.get("start") or params.get("from"), "to": params.get("end") or params.get("to")}


class PeopleWorkView(APIView):
    permission_classes = [IsAdminOrAbove, PeopleWorkEnabled]

    @extend_schema(
        parameters=[
            OpenApiParameter("start", str, description="YYYY-MM-DD"),
            OpenApiParameter("end", str, description="YYYY-MM-DD"),
            OpenApiParameter("tool", str, enum=list(people_work.TOOL_CHOICES), description="기본 all"),
        ],
        responses=PeopleWorkResponse,
    )
    def get(self, request):
        now = timezone.now()
        try:
            period = parse_period(period_params(request.query_params), kst_day(now), settings.DASHBOARD_MAX_DAYS)
        except PeriodError as error:
            raise InvalidPeriod(str(error)) from error
        try:
            return success_response(people_work.build(period, request.query_params.get("tool") or "all"))
        except people_work.InvalidTool as error:
            raise InvalidTool() from error
