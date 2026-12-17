from django.utils import timezone
from drf_spectacular.utils import extend_schema
from rest_framework.views import APIView

from core.views.response import success_response
from usage.roles import IsOperatorOrAbove
from usage.serializers.dashboard import DashboardResponse
from usage.services import status
from usage.services.judge import build
from usage.services.snapshot import load_inputs, to_ms
from usage.models import CollectRun


class DashboardView(APIView):
    permission_classes = [IsOperatorOrAbove]

    @extend_schema(responses=DashboardResponse)
    def get(self, request):
        now = timezone.now()
        now_ms = to_ms(now)
        J_data, S_data = load_inputs(now_ms)
        return success_response({
            "R": build(J_data, S_data, now_ms),
            "J": status.without_last_run(status.tool_state(CollectRun.Tool.JIRA, now)),
            "S": status.without_last_run(status.tool_state(CollectRun.Tool.SMARTSHEET, now)),
            "site": status.site_labels(),
        })
