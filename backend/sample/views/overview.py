from drf_spectacular.utils import extend_schema, inline_serializer
from rest_framework import serializers
from rest_framework.views import APIView

from core.views.response import success_response
from sample import roles
from sample.models import Category, Item


class OverviewView(APIView):
    allowed_roles = {"get": roles.READ}

    @extend_schema(responses=inline_serializer("SampleOverview", {
        "categories": serializers.IntegerField(),
        "items": serializers.IntegerField(),
        "waiting": serializers.IntegerField(),
    }))
    def get(self, request):
        return success_response({
            "categories": Category.objects.count(),
            "items": Item.objects.count(),
            "waiting": Item.objects.filter(status=Item.Status.SUBMITTED).count(),
        })
