from typing import Optional, Sequence
from django.conf import settings
from django.db import transaction
from django.db.models import QuerySet
from django.db.models import Q
from rest_framework.request import Request
from rest_framework import viewsets
from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework.exceptions import NotFound, PermissionDenied, ValidationError
from core.mixins.query_mixins import RetrieveDetailSwitchMixin
from core.mixins.pagination import PaginationMixin
from .response import EnvelopeMixin, success_response
from core import audit
from rest_framework.decorators import action
from core.constants.filters import VIEW_OPTIONS, VIEW_PARAM
from core.constants.soft_delete import MODES_INCLUDING_DELETED, SOFT_DELETE_MODE_PARAM
from core.permissions import can_view_deleted

READ_METHODS = ("GET", "HEAD", "OPTIONS")
WRITE_ACTIONS = ("create", "update", "partial_update")


class SoftDeleteViewSet(EnvelopeMixin, viewsets.ModelViewSet):
    request: Request
    lock_on_write: bool = True

    def get_queryset(self):
        if self.queryset is None:
            raise NotImplementedError("queryset attribute must be set.")

        return self.queryset.for_mode(self.delete_mode())

    def get_object(self):
        if self.lock_on_write and self.request.method not in READ_METHODS:
            lookup_kwarg = self.lookup_url_kwarg or self.lookup_field
            if lookup_kwarg in self.kwargs:
                rows = self.queryset.model._base_manager.select_for_update()
                try:
                    list(rows.filter(**{self.lookup_field: self.kwargs[lookup_kwarg]}).values_list("pk", flat=True))
                except (ValueError, TypeError, DjangoValidationError):
                    raise NotFound()
        return super().get_object()

    def can_view_deleted(self) -> bool:
        return can_view_deleted(self.request.user)

    def delete_mode(self):
        if self.request.method not in READ_METHODS:
            return None
        mode = self.request.query_params.get(SOFT_DELETE_MODE_PARAM)
        if mode in MODES_INCLUDING_DELETED and not self.can_view_deleted():
            raise PermissionDenied("삭제된 항목을 볼 권한이 없습니다.")
        return mode


    def perform_create(self, serializer):
        serializer.save(is_deleted=False)

    def dispatch(self, request, *args, **kwargs):
        if request.method in READ_METHODS:
            return super().dispatch(request, *args, **kwargs)
        with transaction.atomic():
            response = super().dispatch(request, *args, **kwargs)
            if response.status_code >= 400:
                transaction.set_rollback(True)
            return response

    @transaction.atomic
    def destroy(self, request, *args, **kwargs):
        instance = self.get_object()

        self.perform_destroy(instance)
        audit.record(request.user, f"{instance._meta.verbose_name} 삭제", str(instance), target=instance)
        return success_response({'id': instance.pk}, 'Deleted successfully.')


class BaseCommonViewSet(PaginationMixin, RetrieveDetailSwitchMixin, SoftDeleteViewSet):
    FILTER_FIELDS = None
    list_serializer_class = None
    detail_serializer_class = None
    write_serializer_class = None
    prefetch_detail = None
    select_detail = None
    select_list = None
    option_fields: Optional[Sequence[str]] = None

    default_ordering: Optional[Sequence[str]] = None

    def apply_default_ordering(self, qs: QuerySet) -> QuerySet:
        if self.default_ordering:
            return qs.order_by(*self.default_ordering)
        return qs

    def get_serializer_class(self):
        if self.action in WRITE_ACTIONS:
            return self.write_serializer_class or self.serializer_class
        if self.should_use_detail():
            return self.detail_serializer_class or self.serializer_class
        return self.list_serializer_class or self.serializer_class

    def _apply_filters(self, qs: QuerySet) -> QuerySet:
        filter_kwargs = self.get_filter_kwargs() if hasattr(self, 'get_filter_kwargs') else {}
        param_of = {lookup: param for param, lookup in (self.FILTER_FIELDS or {}).items()}
        for lookup, value in filter_kwargs.items():
            try:
                qs = qs.filter(**{lookup: value})
            except (ValueError, TypeError, DjangoValidationError):
                raise ValidationError(
                    {param_of.get(lookup, lookup): "올바른 값이 아닙니다."}, code="invalid_filter_value",
                )
        return qs

    @staticmethod
    def _names(value) -> list:
        return list(value) if isinstance(value, (list, tuple)) else [value]

    def _apply_detail_joins(self, qs: QuerySet) -> QuerySet:
        if not (self.action == 'retrieve' or self.should_use_detail()):
            if self.select_list and not self.is_options_view():
                qs = qs.select_related(*self._names(self.select_list))
            return qs
        if self.select_detail:
            qs = qs.select_related(*self._names(self.select_detail))
        if self.prefetch_detail:
            qs = qs.prefetch_related(*self._names(self.prefetch_detail))
        return qs

    def get_queryset(self):
        qs = super().get_queryset()
        qs = self._apply_filters(qs)
        qs = self._apply_detail_joins(qs)
        return self.apply_default_ordering(qs)

    def is_options_view(self) -> bool:
        return self.request.query_params.get(VIEW_PARAM) == VIEW_OPTIONS

    def list(self, request, *args, **kwargs):
        view = request.query_params.get(VIEW_PARAM)
        if view is None:
            queryset = self.filter_queryset(self.get_queryset())
            if self.should_disable_pagination():
                rows = self.within_unpaged_cap(queryset)
                return success_response(self.get_serializer(rows, many=True).data, many=True)
            page = self.paginate_queryset(queryset)
            return self.get_paginated_response(self.get_serializer(page, many=True).data)
        if view != VIEW_OPTIONS:
            raise ValidationError({VIEW_PARAM: f"알 수 없는 보기입니다: {view}"})
        if not self.option_fields:
            raise ValidationError({VIEW_PARAM: "이 목록은 선택 목록을 제공하지 않습니다."})
        rows = self.within_unpaged_cap(self.filter_queryset(self.get_queryset()).values(*self.option_fields))
        return success_response(rows, many=True)

    @staticmethod
    def within_unpaged_cap(queryset) -> list:
        cap = settings.NO_PAGE_MAX_ROWS
        rows = list(queryset[:cap + 1])
        if len(rows) > cap:
            raise ValidationError(
                {"no_page": f"한 번에 {cap}행까지 받을 수 있습니다. ?page=1 처럼 페이지로 나눠 받아 주세요."},
                code="too_many_rows",
            )
        return rows

    def retrieve(self, request, *args, **kwargs):
        instance = self.get_object()
        serializer = self.get_serializer(instance)
        return success_response(serializer.data)
