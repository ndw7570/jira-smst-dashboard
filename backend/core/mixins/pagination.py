from rest_framework.request import Request
from core.pagination import Pagination


class PaginationMixin:
    pagination_class = Pagination
    pagination_disable_param = "no_page"

    def should_disable_pagination(self) -> bool:
        request: Request = getattr(self, "request", None)
        if getattr(self, "disable_pagination", False):
            return request is None or self.pagination_class.page_query_param not in request.query_params

        if request is None:
            return False

        raw = request.query_params.get(self.pagination_disable_param)
        if raw is not None and str(raw).lower() in ("1", "true", "yes", "y", "on"):
            return True

        return False
