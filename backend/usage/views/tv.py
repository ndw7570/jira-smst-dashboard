from django.utils import timezone
from drf_spectacular.utils import extend_schema
from rest_framework.views import APIView

from core.views.response import success_response
from usage.roles import TvEnabled, TvNetworkOnly
from usage.serializers.tv import TvResponse
from usage.services import tv


class TvView(APIView):
    authentication_classes = []
    permission_classes = [TvEnabled, TvNetworkOnly]

    @extend_schema(responses=TvResponse, auth=[])
    def get(self, request):
        return success_response(tv.build(timezone.now()))
