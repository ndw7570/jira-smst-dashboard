from django.urls import path
from rest_framework.exceptions import ValidationError
from rest_framework.views import APIView

from core.tests.fixture_app.models import Decision


class WriteThenFail(APIView):
    allowed_roles = {"post": ("role_a",)}

    def post(self, request):
        Decision.objects.create(title="half")
        raise ValidationError("멈춤")


urlpatterns = [path("write-then-fail/", WriteThenFail.as_view())]
