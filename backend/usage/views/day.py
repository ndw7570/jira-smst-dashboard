from django.conf import settings
from django.utils import timezone
from django.utils.translation import gettext_lazy as _
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework.exceptions import APIException
from rest_framework.views import APIView

from core import errors
from core.views.response import success_response
from usage.roles import IsOperatorOrAbove
from usage.serializers.day import DayResponse
from usage.services.api_time import kst_day
from usage.services.day import DayError, day_detail, parse_day_query

INVALID_DAY = errors.add(errors.ErrorCode("INVALID_DAY", 40007, 400, _("날짜가 올바르지 않습니다.")))


class InvalidDay(APIException):
    status_code = INVALID_DAY.status
    error_code = INVALID_DAY.name
    default_detail = INVALID_DAY.message


class DayView(APIView):
    permission_classes = [IsOperatorOrAbove]

    @extend_schema(
        parameters=[
            OpenApiParameter("tool", str, description="jira · smartsheet"),
            OpenApiParameter("day", str, description="YYYY-MM-DD"),
        ],
        responses=DayResponse,
    )
    def get(self, request):
        today = kst_day(timezone.now())
        try:
            tool, day = parse_day_query(request.query_params, today, settings.DASHBOARD_MAX_DAYS)
        except DayError as error:
            raise InvalidDay(str(error)) from error
        return success_response(day_detail(tool, day, today))
