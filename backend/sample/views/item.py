from django.db.models import Count
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError

from core.views.common import BaseCommonViewSet
from core.views.response import success_response
from sample import roles
from sample.models import Item, ItemNote
from sample.serializers import (
    ItemDetailSerializer,
    ItemListSerializer,
    ItemNoteSerializer,
    ItemSummarySerializer,
    ItemWriteSerializer,
    RejectSerializer,
)
from sample.services import item_flow

EDITABLE = {Item.Status.DRAFT, Item.Status.REJECTED}


class ItemViewSet(BaseCommonViewSet):
    queryset = Item.objects.all()
    select_list = ("category",)
    list_serializer_class = ItemListSerializer
    detail_serializer_class = ItemDetailSerializer
    write_serializer_class = ItemWriteSerializer
    lock_on_write = True
    FILTER_FIELDS = {
        "title": "title__icontains",
        "status": "status__in",
        "category": "category_id",
        "owner": "owner_id",
        "unapproved": "approved_by__isnull",
    }
    prefetch_detail = ("notes",)
    option_fields = ("id", "title")
    default_ordering = ("-id",)
    allowed_roles = {
        "list": roles.READ,
        "retrieve": roles.READ,
        "summary": roles.READ,
        "approve": roles.APPROVE,
        "reject": roles.APPROVE,
        "*": roles.WRITE,
    }

    def perform_create(self, serializer):
        user = self.request.user
        serializer.save(owner=user, created_by=user.pk)

    def perform_update(self, serializer):
        if serializer.instance.status not in EDITABLE:
            raise ValidationError("제출된 항목은 고칠 수 없습니다.")
        serializer.save()

    def _respond(self, item):
        data = ItemDetailSerializer(item, context=self.get_serializer_context()).data
        return success_response(data)

    @action(detail=True, methods=["post"])
    def submit(self, request, pk=None):
        return self._respond(item_flow.submit(self.get_object().pk, request.user))

    @action(detail=True, methods=["post"])
    def approve(self, request, pk=None):
        return self._respond(item_flow.approve(self.get_object().pk, request.user))

    @action(detail=True, methods=["post"])
    def reject(self, request, pk=None):
        body = RejectSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        item = item_flow.reject(self.get_object().pk, request.user, body.validated_data["reason"])
        return self._respond(item)

    @action(detail=False, methods=["get"])
    def summary(self, request):
        rows = (
            self.get_queryset()
            .order_by()
            .values("status")
            .annotate(count=Count("id"))
            .order_by("status")
        )
        data = ItemSummarySerializer(rows, many=True, context=self.get_serializer_context()).data
        return success_response(data, many=True)


class ItemNoteViewSet(BaseCommonViewSet):
    queryset = ItemNote.objects.all()
    serializer_class = ItemNoteSerializer
    FILTER_FIELDS = {"item": "item_id"}
    default_ordering = ("id",)
    allowed_roles = {"list": roles.READ, "retrieve": roles.READ, "*": roles.WRITE}

    def perform_create(self, serializer):
        serializer.save(created_by=self.request.user.pk)
