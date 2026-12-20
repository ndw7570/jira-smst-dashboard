from django.conf import settings
from django.utils import timezone
from django.utils.translation import gettext_lazy as _
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework.exceptions import APIException
from rest_framework.views import APIView

from core import errors
from core.views.response import success_response
from usage.roles import IsOperatorOrAbove
from usage.serializers.dashboard import DashboardResponse
from usage.services import summary
from usage.services.api_time import kst_day
from usage.services.period import PeriodError, parse_period

INVALID_PERIOD = errors.add(errors.ErrorCode("INVALID_PERIOD", 40005, 400, _("조회 기간이 올바르지 않습니다.")))


class InvalidPeriod(APIException):
    status_code = INVALID_PERIOD.status
    error_code = INVALID_PERIOD.name
    default_detail = INVALID_PERIOD.message


class DashboardView(APIView):
    permission_classes = [IsOperatorOrAbove]

    @extend_schema(
        parameters=[
            OpenApiParameter("from", str, description="YYYY-MM-DD"),
            OpenApiParameter("to", str, description="YYYY-MM-DD"),
        ],
        responses=DashboardResponse,
    )
    def get(self, request):
        now = timezone.now()
        try:
            period = parse_period(request.query_params, kst_day(now), settings.DASHBOARD_MAX_DAYS)
        except PeriodError as error:
            raise InvalidPeriod(str(error)) from error
        return success_response({**summary.summarize(period, now), "tv_enabled": settings.TV_ENABLED})
