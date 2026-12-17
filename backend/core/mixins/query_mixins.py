from typing import Any, Dict
from rest_framework.request import Request
from rest_framework.viewsets import ViewSetMixin
from rest_framework.exceptions import ValidationError
from core.constants.filters import EXCLUDE_FROM_STRICT_CHECK, DETAIL_PARAM

class RetrieveDetailSwitchMixin:
    request: Request
    action: ViewSetMixin
    FILTER_FIELDS: dict = {}
    STRICT_QUERY_PARAMS: bool = True

    EXCLUDE_FROM_STRICT_CHECK = EXCLUDE_FROM_STRICT_CHECK

    def should_use_detail(self) -> bool:
        if self.action == 'retrieve':
            return True
        return self.request.query_params.get(DETAIL_PARAM, '').lower() in ('true', '1')

    def get_allowed_query_params(self) -> set:
        filterset_class = getattr(self, 'filterset_class', None)
        if filterset_class is not None:
            return set(filterset_class.base_filters)
        return set(self.FILTER_FIELDS or {})

    def check_query_params(self) -> None:
        if not self.STRICT_QUERY_PARAMS:
            return

        unknown_keys = (
            set(self.request.query_params)
            - self.get_allowed_query_params()
            - set(self.EXCLUDE_FROM_STRICT_CHECK)
        )
        if unknown_keys:
            raise ValidationError(
                {key: "허용되지 않은 검색 조건입니다." for key in sorted(unknown_keys)},
                code="unknown_query_param",
            )

    def get_filter_kwargs(self) -> Dict[str, Any]:
        request: Request = self.request

        self.check_query_params()

        if getattr(self, 'filterset_class', None) is not None:
            return {}

        result = {}
        for param, lookup in (self.FILTER_FIELDS or {}).items():
            if isinstance(lookup, str) and lookup.endswith('__in'):
                values = request.query_params.getlist(param)
                if values:
                    result[lookup] = values
            elif isinstance(lookup, str):
                value = request.query_params.get(param)
                if value:
                    if lookup.endswith('__isnull'):
                        value = value.lower() == 'true'
                    result[lookup] = value
        return result
