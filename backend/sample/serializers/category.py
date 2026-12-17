from core.serializers.soft_exclusion import SoftDeleteSerializer
from sample.models import Category


class CategorySerializer(SoftDeleteSerializer):
    class Meta:
        model = Category
        fields = ("id", "code", "name", "sort_order", "is_deleted")
        read_only_fields = ("is_deleted",)
