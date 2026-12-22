from django.utils import timezone
from drf_spectacular.utils import extend_schema
from rest_framework.views import APIView

from core.views.response import success_response
from usage.roles import IsAdminOrAbove
from usage.serializers.logins import LoginPageResponse, LoginQuery, LoginSummaryResponse
from usage.services import logins


class LoginSummaryView(APIView):
    permission_classes = [IsAdminOrAbove]

    @extend_schema(responses=LoginSummaryResponse)
    def get(self, request):
        return success_response(logins.summary(timezone.now()))


class LoginListView(APIView):
    permission_classes = [IsAdminOrAbove]

    @extend_schema(parameters=[LoginQuery], responses=LoginPageResponse)
    def get(self, request):
        query = LoginQuery(data=request.query_params)
        query.is_valid(raise_exception=True)
        found = query.validated_data
        return success_response(logins.page(
            found.get("result"), found.get("login_id"), found.get("from"), found.get("to"), found["page"],
        ))
