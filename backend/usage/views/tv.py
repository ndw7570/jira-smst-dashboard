from django.conf import settings
from django.utils import timezone
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework.views import APIView

from core.views.response import success_response
from usage.roles import TvEnabled, TvNetworkOnly
from usage.serializers.tv import TvResponse
from usage.services import logins, tv
from usage.services.api_time import kst_day
from usage.services.period import PeriodError, parse_period
from usage.views.dashboard import InvalidPeriod


class TvView(APIView):
    authentication_classes = []
    permission_classes = [TvEnabled, TvNetworkOnly]

    @extend_schema(
        parameters=[
            OpenApiParameter("from", str, description="YYYY-MM-DD"),
            OpenApiParameter("to", str, description="YYYY-MM-DD"),
        ],
        responses=TvResponse,
        auth=[],
    )
    def get(self, request):
        now = timezone.now()
        try:
            period = parse_period(request.query_params, kst_day(now), settings.DASHBOARD_MAX_DAYS)
        except PeriodError as error:
            raise InvalidPeriod(str(error)) from error
        return success_response({**tv.build(now, period), "login": logins.tv_line(now)})
