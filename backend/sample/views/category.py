from core.views.common import BaseCommonViewSet
from sample import roles
from sample.models import Category
from sample.serializers import CategorySerializer


class CategoryViewSet(BaseCommonViewSet):
    queryset = Category.objects.all()
    serializer_class = CategorySerializer
    FILTER_FIELDS = {"name": "name__icontains", "code": "code"}
    default_ordering = ("sort_order", "id")
    disable_pagination = True
    option_fields = ("id", "name")
    allowed_roles = {"list": roles.READ, "retrieve": roles.READ, "*": roles.WRITE}
