from rest_framework import serializers

from core.serializers.soft_exclusion import SoftDeletePlainSerializer, SoftDeleteSerializer
from sample.models import Category, Item, ItemNote


class ItemNoteSerializer(SoftDeleteSerializer):
    class Meta:
        model = ItemNote
        fields = ("id", "item", "body", "created_by", "created_at", "is_deleted")
        read_only_fields = ("created_by", "created_at", "is_deleted")


class ItemListSerializer(SoftDeleteSerializer):
    category_name = serializers.CharField(source="category.name", read_only=True)
    status_label = serializers.CharField(source="get_status_display", read_only=True)

    class Meta:
        model = Item
        fields = ("id", "title", "status", "status_label", "category", "category_name", "is_deleted")
        read_only_fields = fields


class ItemDetailSerializer(ItemListSerializer):
    notes = ItemNoteSerializer(many=True, read_only=True)

    class Meta(ItemListSerializer.Meta):
        fields = (
            *ItemListSerializer.Meta.fields,
            "body", "owner", "created_by", "approved_by", "approved_at",
            "created_at", "updated_at", "notes",
        )
        read_only_fields = fields


class ItemWriteSerializer(SoftDeleteSerializer):
    category = serializers.PrimaryKeyRelatedField(queryset=Category.objects.all())

    class Meta:
        model = Item
        fields = ("id", "title", "body", "category", "status", "is_deleted")
        read_only_fields = ("status", "is_deleted")


class RejectSerializer(serializers.Serializer):
    reason = serializers.CharField(max_length=200)


class ItemSummarySerializer(SoftDeletePlainSerializer):
    status = serializers.CharField()
    count = serializers.IntegerField()
