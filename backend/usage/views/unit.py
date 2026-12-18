from django.conf import settings
from django.utils import timezone
from django.utils.translation import gettext_lazy as _
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework.exceptions import APIException
from rest_framework.views import APIView

from core import errors
from core.views.response import success_response
from usage.roles import IsOperatorOrAbove
from usage.serializers.unit import UnitResponse
from usage.services.api_time import kst_day
from usage.services.period import PeriodError, parse_period
from usage.services.unit import UnitNotFound, unit_detail
from usage.views.dashboard import InvalidPeriod

UNIT_NOT_FOUND = errors.add(errors.ErrorCode("UNIT_NOT_FOUND", 40403, 404, _("찾는 단위가 없습니다.")))


class UnitMissing(APIException):
    status_code = UNIT_NOT_FOUND.status
    error_code = UNIT_NOT_FOUND.name
    default_detail = UNIT_NOT_FOUND.message


class UnitView(APIView):
    permission_classes = [IsOperatorOrAbove]

    @extend_schema(
        parameters=[
            OpenApiParameter("id", str, description="j:<id> · w:<id|other> · s:<id>"),
            OpenApiParameter("from", str, description="YYYY-MM-DD"),
            OpenApiParameter("to", str, description="YYYY-MM-DD"),
        ],
        responses=UnitResponse,
    )
    def get(self, request):
        now = timezone.now()
        try:
            period = parse_period(request.query_params, kst_day(now), settings.DASHBOARD_MAX_DAYS)
        except PeriodError as error:
            raise InvalidPeriod(str(error)) from error
        try:
            return success_response(unit_detail(request.query_params.get("id", ""), period))
        except UnitNotFound as error:
            raise UnitMissing() from error
